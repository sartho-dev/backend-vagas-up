import { AppError } from "../../../shared/errors/AppError";
import { IEmailSender } from "../../../shared/services/EmailSender";
import { IAdvertiserRepository } from "../../advertiser/interfaces/IAdvertiserRepository";
import { IResponsibleRepository } from "../../advertiser/interfaces/IResponsibleRepository";
import { VerificationStatus } from "../../advertiser/types/AdvertiserEnums";
import { Formation } from "../../formation/schema/Formation.schema";
import { Student } from "../../student/schema/Student.schema";
import { StudentLanguage } from "../../student/schema/StudentLanguage.schema";
import { StudentSkill } from "../../student/schema/StudentSkill.schema";
import { toCandidateForAdvertiser } from "../../student/service/toCandidateForAdvertiser";
import { ITalentRepository } from "../interfaces/ITalentRepository";
import {
  ContactResult,
  TalentCandidateSummary,
  TalentSearchResult,
  toContactResult,
} from "../types/TalentTypes";
import {
  CreateContactInput,
  SearchTalentQuery,
  TALENT_SEARCH_PAGE_SIZE,
} from "../validators/TalentValidator";

const CANDIDATE_NOT_FOUND = "Candidato não encontrado";
const TALENT_FORBIDDEN =
  "Apenas anunciantes verificados podem acessar o banco de talentos";

function groupByStudent<T extends { studentId: string }>(
  items: T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(item.studentId);
    if (list) list.push(item);
    else map.set(item.studentId, [item]);
  }
  return map;
}

function toSummary(
  student: Student,
  formations: Formation[],
  skills: StudentSkill[],
  languages: StudentLanguage[],
): TalentCandidateSummary {
  return {
    id: student.id,
    name: student.name,
    city: student.city,
    educationLevel: student.educationLevel,
    visibility: student.visibility,
    photoUrl: student.photoUrl,
    bio: student.bio,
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
    skills: skills.map((skill) => skill.name).sort((a, b) => a.localeCompare(b)),
    languages: languages
      .map((language) => ({ name: language.name, level: language.level }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export class TalentService {
  constructor(
    private talent: ITalentRepository,
    private responsibles: IResponsibleRepository,
    private advertisers: IAdvertiserRepository,
    private mailer: IEmailSender,
  ) {}

  // RN-V5: só anunciante VERIFICADO acessa o banco de talentos. A verificação
  // é lida do banco a cada chamada porque pode mudar (o admin verifica ou o
  // anunciante troca o nome e volta para pendente).
  private async assertVerifiedAdvertiser(responsibleId: string) {
    const responsible = await this.responsibles.findById(responsibleId);

    if (!responsible) {
      throw new AppError("Responsável não encontrado", 404);
    }

    const advertiser = await this.advertisers.findById(responsible.advertiserId);

    if (!advertiser) {
      throw new AppError("Anunciante não encontrado", 404);
    }

    if (!advertiser.active) {
      throw new AppError("Anunciante desativado", 403);
    }

    if (advertiser.verification !== VerificationStatus.VERIFIED) {
      throw new AppError(TALENT_FORBIDDEN, 403);
    }

    return { responsible, advertiser };
  }

  // RF27: busca paginada. As relações da página inteira são carregadas em
  // consultas separadas e agrupadas em memória — nenhuma consulta por
  // candidato e nenhum join cartesiano (RNF04).
  async searchService(
    responsibleId: string,
    options: SearchTalentQuery,
  ): Promise<TalentSearchResult> {
    await this.assertVerifiedAdvertiser(responsibleId);

    const { items, total } = await this.talent.search({
      educationLevel: options.educationLevel,
      courseId: options.courseId,
      city: options.city,
      keyword: options.keyword,
      skill: options.skill,
      language: options.language,
      page: options.page,
      limit: TALENT_SEARCH_PAGE_SIZE,
    });

    const relations = await this.talent.findListRelations(
      items.map((student) => student.id),
    );
    const formations = groupByStudent(relations.formations);
    const skills = groupByStudent(relations.skills);
    const languages = groupByStudent(relations.languages);

    return {
      items: items.map((student) =>
        toSummary(
          student,
          formations.get(student.id) ?? [],
          skills.get(student.id) ?? [],
          languages.get(student.id) ?? [],
        ),
      ),
      total,
      page: options.page,
      limit: TALENT_SEARCH_PAGE_SIZE,
    };
  }

  // RF27 / RN-C8: perfil completo do candidato visível — o mesmo DTO da
  // visão de candidaturas (task 17), sem CPF nem data de nascimento.
  async getCandidateService(
    responsibleId: string,
    candidateId: string,
  ) {
    await this.assertVerifiedAdvertiser(responsibleId);

    const student = await this.talent.findVisibleById(candidateId);

    if (!student) {
      // RN-C9: `oculto` (ou inativo) não existe no banco de talentos. 404,
      // não 403, para não confirmar que o id é de um candidato existente.
      throw new AppError(CANDIDATE_NOT_FOUND, 404);
    }

    const relations = await this.talent.findProfileRelations(candidateId);

    student.phones = relations.phones;
    student.languages = relations.languages;
    student.experiences = relations.experiences;
    student.skills = relations.skills;
    student.certifications = relations.certifications;

    return toCandidateForAdvertiser(student, relations.formations);
  }

  // RF27: enviar mensagem de interesse. O contato é confirmado antes do
  // e-mail; a falha do envio não desfaz o contato, e a notificação no site
  // (task 21) entra na mesma transação do contato.
  async createContactService(
    responsibleId: string,
    candidateId: string,
    input: CreateContactInput,
  ): Promise<ContactResult> {
    const { advertiser } = await this.assertVerifiedAdvertiser(responsibleId);

    const candidate = await this.talent.findVisibleById(candidateId);

    if (!candidate) {
      throw new AppError(CANDIDATE_NOT_FOUND, 404);
    }

    const contact = await this.talent.createContact({
      advertiserId: advertiser.id,
      candidateId: candidate.id,
      sentBy: responsibleId,
      message: input.message,
    });

    // Depois do commit do contato, e nunca antes: se o SMTP falhar, o
    // registro do contato já está gravado e a resposta ainda é 201.
    // TASK 21: quando a tabela `notifications` existir, é ela que garante
    // que o candidato veja o contato mesmo com o e-mail fora do ar.
    try {
      await this.mailer.send({
        to: candidate.email,
        subject: "Mensagem de interesse de um anunciante",
        body:
          `${advertiser.displayName} tem interesse no seu perfil no Estagia CG.\n\n` +
          `Mensagem:\n${contact.message}\n\n` +
          "Acesse o site para ver o perfil do anunciante e responder.",
      });
    } catch {
      // Falha de e-mail não desfaz o contato (TASK 21). Não há o que
      // relançar aqui: o contato já está persistido.
    }

    return toContactResult(contact);
  }
}
