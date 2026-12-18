import { AppError } from "../../../shared/errors/AppError";
import { config } from "../../../shared/config";
import { ageInYears } from "../../../shared/services/CalculatorBirthDate";
import { VacancyType } from "../../../shared/types/VacancyType";
import { IFormationRepository } from "../../formation/interfaces/IFormationRepository";
import { Formation } from "../../formation/schema/Formation.schema";
import { IResponsibleRepository } from "../../advertiser/interfaces/IResponsibleRepository";
import { IStudentRepository } from "../../student/interfaces/IStudentRepository";
import { Student } from "../../student/schema/Student.schema";
import {
  EDUCATION_LEVEL_ORDER,
  EducationLevel,
} from "../../student/types/StudentEnums";
import { IVacancyRepository } from "../../vacancy/interfaces/IVacancyRepository";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import {
  ADULT_AGE,
  APPRENTICE_MAX_AGE,
  APPRENTICE_MIN_AGE,
  MIN_WORK_AGE,
  VacancySituation,
} from "../../vacancy/types/VacancyEnums";
import { AccountRole } from "../../auth/types/AccountRole";
import { IApplicationRepository } from "../interfaces/IApplicationRepository";
import { Application } from "../schema/Application.schema";
import { ApplicationHistory } from "../schema/ApplicationHistory.schema";
import { ApplicationSituation } from "../types/ApplicationEnums";
import {
  AdvertiserApplicationResult,
  ApplicationHistoryActor,
  ApplicationHistoryResult,
  ApplicationResult,
  CandidateForAdvertiserResult,
} from "../types/ApplicationTypes";
import {
  CreateApplicationInput,
  UpdateApplicationSituationInput,
} from "../validators/ApplicationValidator";

const NOT_FOUND = "Candidatura não encontrada";

function toHistoryResult(history: ApplicationHistory): ApplicationHistoryResult {
  const changedBy: ApplicationHistoryActor | null =
    history.changedBy !== null && history.changedByRole !== null
      ? { id: history.changedBy, role: history.changedByRole }
      : null;

  return {
    id: history.id,
    previousSituation: history.previousSituation,
    newSituation: history.newSituation,
    changedBy,
    note: history.note,
    changedAt: history.changedAt,
  };
}

function sortedHistory(application: Application): ApplicationHistoryResult[] {
  return [...(application.history ?? [])]
    .sort(
      (a, b) =>
        a.changedAt.getTime() - b.changedAt.getTime() ||
        a.id.localeCompare(b.id),
    )
    .map(toHistoryResult);
}

function toApplicationResult(application: Application): ApplicationResult {
  return {
    id: application.id,
    vacancyId: application.vacancyId,
    vacancyTitle: application.vacancy.title,
    vacancyType: application.vacancy.type,
    vacancyCity: application.vacancy.city,
    advertiserName: application.vacancy.advertiser.displayName,
    situation: application.situation,
    note: application.note,
    createdAt: application.createdAt,
    history: sortedHistory(application),
  };
}

function byNewest(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}

// RN-C8: nome, e-mail, telefone, cidade, escolaridade, formações e perfil
// profissional. CPF e data de nascimento NÃO entram neste mapper — mesmo que
// estejam carregados na entidade `Student`, não há campo para onde vazarem.
function toCandidateForAdvertiser(
  student: Student,
  formations: Formation[],
): CandidateForAdvertiserResult {
  return {
    id: student.id,
    name: student.name,
    email: student.email,
    city: student.city,
    educationLevel: student.educationLevel,
    phones: (student.phones ?? []).map((phone) => ({
      number: phone.number,
      isWhatsapp: phone.isWhatsapp,
    })),
    formations: formations.map((formation) => ({
      id: formation.id,
      level: formation.level,
      courseId: formation.courseId,
      courseName: formation.course?.name ?? null,
      institution: formation.institution,
      status: formation.status,
      startDate: formation.startDate,
      endDate: formation.endDate,
    })),
    bio: student.bio,
    photoUrl: student.photoUrl,
    resumeUrl: student.resumeUrl,
    linkedinUrl: student.linkedinUrl,
    portfolioUrl: student.portfolioUrl,
    languages: (student.languages ?? [])
      .map((language) => ({ name: language.name, level: language.level }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    experiences: (student.experiences ?? [])
      .map((experience) => ({
        company: experience.company,
        role: experience.role,
        startDate: experience.startDate,
        endDate: experience.endDate,
        description: experience.description,
      }))
      .sort((a, b) => byNewest(a.startDate, b.startDate)),
    skills: (student.skills ?? [])
      .map((skill) => skill.name)
      .sort((a, b) => a.localeCompare(b)),
    certifications: (student.certifications ?? [])
      .map((certification) => ({
        name: certification.name,
        issuer: certification.issuer,
        issuedAt: certification.issuedAt,
        expiresAt: certification.expiresAt,
        credentialUrl: certification.credentialUrl,
      }))
      .sort((a, b) => byNewest(a.issuedAt, b.issuedAt)),
  };
}

export class ApplicationService {
  constructor(
    private applications: IApplicationRepository,
    private vacancies: IVacancyRepository,
    private students: IStudentRepository,
    private formations: IFormationRepository,
    private responsibles: IResponsibleRepository,
    // Relógio injetável: a RN-VG9 e os cortes de prazo dependem do
    // instante, e os testes precisam controlá-lo.
    private now: () => Date = () => new Date(),
  ) {}

  // RF15: candidatar-se. O candidato só manda a vaga; identidade vem da
  // sessão. Todas as regras de elegibilidade (RN-C3, RN-C4, RN-VG9) são
  // checadas antes de gravar, e a RN-C5 tem a checagem amigável + o UK.
  async applyService(
    studentId: string,
    data: CreateApplicationInput,
  ): Promise<ApplicationResult> {
    const now = this.now();
    const vacancy = await this.vacancies.findById(data.vacancyId);

    if (!vacancy) {
      throw new AppError("Vaga não encontrada", 404);
    }

    this.assertVacancyOpen(vacancy, now);

    // `findById` devolve só candidato ativo (a sessão já garante, mas o
    // service não depende do middleware para a regra).
    const student = await this.students.findById(studentId);

    if (!student) {
      throw new AppError("Candidato não encontrado", 404);
    }

    this.assertEducationLevel(student.educationLevel, vacancy.minEducation);
    await this.assertInternshipFormation(student.id, vacancy);
    this.assertAge(student, vacancy, now);

    // RN-C5: a checagem amigável; o UK (vacancy_id, student_id) é a garantia
    // contra duas candidaturas simultâneas.
    if (
      await this.applications.existsByVacancyAndStudent(vacancy.id, studentId)
    ) {
      throw new AppError("Você já se candidatou a esta vaga", 409);
    }

    const created = await this.applications.create({
      vacancyId: vacancy.id,
      studentId,
    });

    return toApplicationResult(created);
  }

  // RF17: acompanhar as próprias candidaturas.
  async listOwnService(studentId: string): Promise<ApplicationResult[]> {
    const applications = await this.applications.listByStudent(studentId);

    return applications.map(toApplicationResult);
  }

  async getOwnService(
    studentId: string,
    id: string,
  ): Promise<ApplicationResult> {
    const application = await this.applications.findOwned(id, studentId);

    if (!application) {
      throw new AppError(NOT_FOUND, 404);
    }

    return toApplicationResult(application);
  }

  // RF16 / RN-C6: só o candidato cancela, e só enquanto não final. Cancelada
  // é final e não reabre; a RN-C5 continua valendo mesmo depois.
  async cancelOwnService(
    studentId: string,
    id: string,
  ): Promise<ApplicationResult> {
    const outcome = await this.applications.transition(id, {
      nextSituation: ApplicationSituation.CANCELLED,
      studentId,
      actor: { accountId: studentId, role: AccountRole.STUDENT },
      now: this.now(),
    });

    if (outcome === "not_found") {
      throw new AppError(NOT_FOUND, 404);
    }

    if (outcome === "invalid_transition") {
      throw new AppError(
        "Candidatura em situação final não pode ser cancelada",
        409,
      );
    }

    const updated = await this.applications.findOwned(id, studentId);

    if (!updated) {
      throw new AppError(NOT_FOUND, 404);
    }

    return toApplicationResult(updated);
  }

  // RF26: o responsável só alcança candidaturas das vagas do próprio
  // anunciante. O critério de aceitação da task 17 pede 403 para vaga de
  // outro anunciante (não 404 como nas rotas /me de recursos do próprio
  // dono): a rota de vaga existe e o responsável autenticado está tentando
  // usá-la sobre uma vaga que não é dele.
  private async assertOwnVacancy(
    responsibleId: string,
    vacancyId: string,
  ): Promise<{ advertiserId: string; vacancy: Vacancy }> {
    const responsible = await this.responsibles.findById(responsibleId);

    if (!responsible) {
      throw new AppError("Responsável não encontrado", 404);
    }

    const vacancy = await this.vacancies.findById(vacancyId);

    if (!vacancy) {
      throw new AppError("Vaga não encontrada", 404);
    }

    if (vacancy.advertiserId !== responsible.advertiserId) {
      throw new AppError("Esta vaga não pertence ao seu anunciante", 403);
    }

    return { advertiserId: responsible.advertiserId, vacancy };
  }

  async listByVacancyService(
    responsibleId: string,
    vacancyId: string,
  ): Promise<AdvertiserApplicationResult[]> {
    await this.assertOwnVacancy(responsibleId, vacancyId);

    const applications =
      await this.applications.listByVacancy(vacancyId);

    return await Promise.all(
      applications.map((application) =>
        this.toAdvertiserApplicationResult(application),
      ),
    );
  }

  // RF26 / RN-C6: o anunciante faz entrevista, aprovação e rejeição — nunca
  // cancelamento (reservado ao candidato ou ao sistema). A transição e o
  // histórico rodam juntos e com lock (RN-C7).
  async updateSituationByAdvertiserService(
    responsibleId: string,
    vacancyId: string,
    applicationId: string,
    data: UpdateApplicationSituationInput,
  ): Promise<AdvertiserApplicationResult> {
    const { advertiserId } = await this.assertOwnVacancy(
      responsibleId,
      vacancyId,
    );

    const outcome = await this.applications.transition(applicationId, {
      nextSituation: data.situation,
      note: data.note,
      advertiserId,
      vacancyId,
      actor: { accountId: responsibleId, role: AccountRole.RESPONSIBLE },
      now: this.now(),
    });

    if (outcome === "not_found") {
      throw new AppError(NOT_FOUND, 404);
    }

    if (outcome === "invalid_transition") {
      throw new AppError(
        "Mudança de situação inválida para esta candidatura",
        409,
      );
    }

    if (outcome === "positions_filled") {
      throw new AppError(
        "A vaga já atingiu o número máximo de candidatos aprovados",
        409,
      );
    }

    const updated = await this.applications.findOwnedByVacancy(
      applicationId,
      vacancyId,
    );

    if (!updated) {
      throw new AppError(NOT_FOUND, 404);
    }

    return await this.toAdvertiserApplicationResult(updated);
  }

  private async toAdvertiserApplicationResult(
    application: Application,
  ): Promise<AdvertiserApplicationResult> {
    const formations = await this.formations.listByStudent(
      application.studentId,
    );

    return {
      id: application.id,
      vacancyId: application.vacancyId,
      situation: application.situation,
      note: application.note,
      createdAt: application.createdAt,
      history: sortedHistory(application),
      candidate: toCandidateForAdvertiser(application.student, formations),
    };
  }

  private assertVacancyOpen(vacancy: Vacancy, now: Date): void {
    if (vacancy.situation !== VacancySituation.OPEN) {
      throw new AppError("Esta vaga não está aberta para candidaturas", 409);
    }

    // RN-VG2 / RN-VG3: a rotina que encerra vencidas é diária (task 22);
    // conferir as DATAS aqui evita candidatura em vaga aberta já vencida.
    if (
      vacancy.expiresAt === null ||
      vacancy.expiresAt.getTime() <= now.getTime()
    ) {
      throw new AppError("O prazo de validade desta vaga expirou", 409);
    }

    if (
      vacancy.deadline !== null &&
      vacancy.deadline.getTime() <= now.getTime()
    ) {
      throw new AppError("O prazo de candidatura desta vaga expirou", 409);
    }
  }

  // RN-C3: escolaridade do candidato ≥ mínima da vaga, pela ordem fixa da
  // RN-C2 (EDUCATION_LEVEL_ORDER).
  private assertEducationLevel(
    candidateLevel: EducationLevel,
    requiredLevel: EducationLevel,
  ): void {
    if (
      EDUCATION_LEVEL_ORDER.indexOf(candidateLevel) <
      EDUCATION_LEVEL_ORDER.indexOf(requiredLevel)
    ) {
      throw new AppError(
        "Sua escolaridade é inferior à escolaridade mínima exigida pela vaga",
        403,
      );
    }
  }

  // RN-C4: estágio exige ao menos uma formação EM ANDAMENTO; se a vaga
  // indicou curso, a formação precisa ser nesse curso.
  private async assertInternshipFormation(
    studentId: string,
    vacancy: Vacancy,
  ): Promise<void> {
    if (vacancy.type !== VacancyType.INTERNSHIP) return;

    const hasFormation = await this.formations.hasInProgress(
      studentId,
      vacancy.courseId,
    );

    if (!hasFormation) {
      throw new AppError(
        vacancy.courseId
          ? "Vagas de estágio exigem formação em andamento no curso indicado"
          : "Vagas de estágio exigem formação em andamento",
        403,
      );
    }
  }

  // RN-VG9: a vaga não define faixa de idade; os limites vêm da lei.
  // Jovem aprendiz: 14 a 24 anos; emprego/estágio sem a marca: a partir de
  // 16; qualquer vaga com `requiresAdult`: a partir de 18. A idade é contada
  // no fuso de negócio, como na RN-C1.
  private assertAge(student: Student, vacancy: Vacancy, now: Date): void {
    const age = ageInYears(student.birthDate, now, config.timezone);

    const minAge = vacancy.requiresAdult
      ? ADULT_AGE
      : vacancy.type === VacancyType.APPRENTICE
        ? APPRENTICE_MIN_AGE
        : MIN_WORK_AGE;

    if (age < minAge) {
      throw new AppError(
        vacancy.requiresAdult
          ? "Esta vaga exige candidatos com 18 anos ou mais"
          : `Esta vaga aceita candidatos a partir de ${minAge} anos`,
        403,
      );
    }

    if (
      vacancy.type === VacancyType.APPRENTICE &&
      age > APPRENTICE_MAX_AGE
    ) {
      throw new AppError(
        `Vaga de jovem aprendiz aceita candidatos de ${APPRENTICE_MIN_AGE} a ${APPRENTICE_MAX_AGE} anos`,
        403,
      );
    }
  }
}
