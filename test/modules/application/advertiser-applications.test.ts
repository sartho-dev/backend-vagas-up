// POR QUE EXISTE: a visão do anunciante é o outro lado da candidatura. Aqui
// a posse é por anunciante (não pelo responsável que criou a vaga), a
// resposta precisa esconder CPF e data de nascimento (RN-C8), e cada
// mudança de situação vira linha de histórico (RNF07). A RN-C6 diz quem
// pode fazer cada transição e a RN-C7 limita aprovações ao número de
// posições — inclusive quando duas aprovações chegam juntas.
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import {
  createTestContext,
  TestContext,
  loginAs,
  authHeader,
} from "../../utils/app";
import { truncateAll } from "../../setup/truncate";
import {
  createAdvertiser,
  createCourse,
  createStudent,
  createVacancy,
  DEFAULT_PASSWORD,
} from "../../utils/fixtures";
import { EducationLevel } from "@/modules/student/types/StudentEnums";
import { Student } from "@/modules/student/schema/Student.schema";
import { StudentLanguage, LanguageLevel } from "@/modules/student/schema/StudentLanguage.schema";
import { StudentPhone } from "@/modules/student/schema/StudentPhone.schema";
import { StudentSkill } from "@/modules/student/schema/StudentSkill.schema";
import { StudentExperience } from "@/modules/student/schema/StudentExperience.schema";
import { StudentCertification } from "@/modules/student/schema/StudentCertification.schema";
import { FormationStatus } from "@/modules/formation/types/FormationEnums";
import { Formation } from "@/modules/formation/schema/Formation.schema";
import { Vacancy } from "@/modules/vacancy/schema/Vacancy.schema";
import { VacancySituation } from "@/modules/vacancy/types/VacancyEnums";
import { Application } from "@/modules/application/schema/Application.schema";
import { ApplicationHistory } from "@/modules/application/schema/ApplicationHistory.schema";
import { ApplicationSituation } from "@/modules/application/types/ApplicationEnums";
import { ApplicationRepository } from "@/modules/application/repository/ApplicationRepository";
import { AccountRole } from "@/modules/auth/types/AccountRole";

let ctx: TestContext;

const STUDENT_APPLICATIONS = "/api/v1/students/me/applications";
const DAY_MS = 24 * 60 * 60 * 1000;

function futureDate(days = 30): Date {
  return new Date(Date.now() + days * DAY_MS);
}

let slugSeq = 0;
async function createOpenVacancy(
  advertiserId: string,
  createdBy: string,
  overrides: Partial<Vacancy> = {},
): Promise<Vacancy> {
  slugSeq += 1;
  return await createVacancy(ctx.dataSource, advertiserId, createdBy, {
    situation: VacancySituation.OPEN,
    publishedAt: new Date(),
    expiresAt: futureDate(30),
    slug: `vaga-anunciante-${Date.now()}-${slugSeq}`,
    ...overrides,
  });
}

async function setupVacancy(
  overrides: Partial<Vacancy> = {},
  advertiserOverrides: Parameters<typeof createAdvertiser>[2] = {},
) {
  const { advertiser, responsible } = await createAdvertiser(
    ctx.dataSource,
    ctx.hasher,
    advertiserOverrides,
  );
  const vacancy = await createOpenVacancy(
    advertiser.id,
    responsible.id,
    overrides,
  );

  return { advertiser, responsible, vacancy };
}

async function addFormation(
  studentId: string,
  overrides: Partial<Formation> = {},
): Promise<Formation> {
  const repository = ctx.dataSource.getRepository(Formation);
  return await repository.save(
    repository.create({
      studentId,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      courseId: null,
      institution: "UFMS",
      status: FormationStatus.IN_PROGRESS,
      startDate: "2024-02-01",
      endDate: null,
      ...overrides,
    }),
  );
}

type ApplicantOptions = Partial<Student> & {
  phoneNumbers?: string[];
  withFormation?: boolean;
  courseId?: string | null;
  formationOverrides?: Partial<Formation>;
};

async function createApplicant(options: ApplicantOptions = {}) {
  const {
    withFormation = true,
    courseId = null,
    formationOverrides = {},
    ...studentOverrides
  } = options;

  const student = await createStudent(ctx.dataSource, ctx.hasher, {
    educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    birthDate: "2000-01-01",
    ...studentOverrides,
  });

  if (withFormation) {
    await addFormation(student.id, { courseId, ...formationOverrides });
  }

  const auth = await loginAs(ctx, student.email, DEFAULT_PASSWORD);
  return { student, token: auth.token };
}

function applyToVacancy(token: string, vacancyId: string) {
  return ctx.request
    .post(STUDENT_APPLICATIONS)
    .set(authHeader(token))
    .send({ vacancyId });
}

async function createApplication(
  vacancyId: string,
  options: ApplicantOptions = {},
) {
  const applicant = await createApplicant(options);
  const response = await applyToVacancy(applicant.token, vacancyId);
  expect(response.status).toBe(201);

  return { ...applicant, applicationId: response.body.data.id as string };
}

function loginResponsible(email: string) {
  return loginAs(ctx, email, DEFAULT_PASSWORD);
}

function listVacancyApplications(vacancyId: string, token: string) {
  return ctx.request
    .get(`/api/v1/vacancies/${vacancyId}/applications`)
    .set(authHeader(token));
}

function updateApplicationSituation(
  vacancyId: string,
  applicationId: string,
  token: string,
  body: Record<string, unknown>,
) {
  return ctx.request
    .patch(`/api/v1/vacancies/${vacancyId}/applications/${applicationId}`)
    .set(authHeader(token))
    .send(body);
}

// RN-C8: além de nenhum campo se chamar cpf/birthDate, os valores também
// não podem aparecer escondidos dentro de outro texto.
function assertNoSensitiveCandidateData(
  value: unknown,
  cpf: string,
  birthDate: string,
): void {
  const seen = new Set<object>();

  const visit = (node: unknown): void => {
    if (typeof node === "string") {
      expect(node).not.toContain(cpf);
      expect(node).not.toContain(birthDate);
      return;
    }

    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    if (node !== null && typeof node === "object") {
      if (seen.has(node)) return;
      seen.add(node);

      for (const [key, child] of Object.entries(node)) {
        expect(["cpf", "birthdate", "birth_date"]).not.toContain(
          key.toLowerCase(),
        );
        visit(child);
      }
    }
  };

  visit(value);
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
});

describe("RF26 / RN-C8 — listar candidatos da própria vaga", () => {
  it("devolve o perfil profissional completo sem CPF nem data de nascimento", async () => {
    const course = await createCourse(ctx.dataSource, {
      name: "Análise e Desenvolvimento de Sistemas",
    });
    const { responsible, vacancy } = await setupVacancy({
      courseId: course.id,
      minEducation: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    });
    const applicant = await createApplicant({
      cpf: "39053344705",
      name: "Ana Candidata",
      email: "ana@test.local",
      birthDate: "2000-01-01",
      city: "Campo Grande",
      phoneNumbers: ["67988887777", "67999999999"],
      courseId: course.id,
      formationOverrides: {
        level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
        institution: "UFMS",
        startDate: "2024-03-01",
      },
    });

    await ctx.dataSource.getRepository(Student).update(applicant.student.id, {
      bio: "Desenvolvedora em formação",
      photoUrl: "https://cdn.example.com/ana.jpg",
      resumeUrl: "https://drive.google.com/file/d/curriculo/view",
      linkedinUrl: "https://www.linkedin.com/in/ana",
      portfolioUrl: "https://github.com/ana",
    });
    await ctx.dataSource
      .getRepository(StudentPhone)
      .update(
        { studentId: applicant.student.id, number: "67988887777" },
        { isWhatsapp: true },
      );

    const languageRepo = ctx.dataSource.getRepository(StudentLanguage);
    await languageRepo.save([
      languageRepo.create({
        studentId: applicant.student.id,
        name: "Inglês",
        level: LanguageLevel.FLUENT,
      }),
      languageRepo.create({
        studentId: applicant.student.id,
        name: "Espanhol",
        level: LanguageLevel.INTERMEDIATE,
      }),
    ]);

    const skillRepo = ctx.dataSource.getRepository(StudentSkill);
    await skillRepo.save([
      skillRepo.create({ studentId: applicant.student.id, name: "TypeScript" }),
      skillRepo.create({ studentId: applicant.student.id, name: "SQL" }),
    ]);

    const experienceRepo = ctx.dataSource.getRepository(StudentExperience);
    await experienceRepo.save(
      experienceRepo.create({
        studentId: applicant.student.id,
        company: "ONG Exemplo",
        role: "Monitora",
        startDate: "2023-01-01",
        endDate: null,
        description: "Apoio em aulas de programação",
      }),
    );

    const certificationRepo = ctx.dataSource.getRepository(
      StudentCertification,
    );
    await certificationRepo.save(
      certificationRepo.create({
        studentId: applicant.student.id,
        name: "AWS Cloud Practitioner",
        issuer: "AWS",
        issuedAt: "2025-05-10",
        expiresAt: null,
        credentialUrl: "https://www.credly.com/badges/exemplo",
      }),
    );

    const created = await applyToVacancy(applicant.token, vacancy.id);
    expect(created.status).toBe(201);

    const auth = await loginResponsible(responsible.email);
    const response = await listVacancyApplications(vacancy.id, auth.token);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);

    const item = response.body.data[0];
    expect(item).toMatchObject({
      id: created.body.data.id,
      vacancyId: vacancy.id,
      situation: ApplicationSituation.UNDER_REVIEW,
      note: null,
      history: [],
      candidate: {
        id: applicant.student.id,
        name: "Ana Candidata",
        email: "ana@test.local",
        city: "Campo Grande",
        educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
        bio: "Desenvolvedora em formação",
        photoUrl: "https://cdn.example.com/ana.jpg",
        resumeUrl: "https://drive.google.com/file/d/curriculo/view",
        linkedinUrl: "https://www.linkedin.com/in/ana",
        portfolioUrl: "https://github.com/ana",
      },
    });

    expect(item.candidate.phones).toHaveLength(2);
    expect(item.candidate.phones).toEqual(
      expect.arrayContaining([
        { number: "67988887777", isWhatsapp: true },
        { number: "67999999999", isWhatsapp: false },
      ]),
    );
    expect(item.candidate.formations).toEqual([
      expect.objectContaining({
        level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
        courseId: course.id,
        courseName: "Análise e Desenvolvimento de Sistemas",
        institution: "UFMS",
        status: FormationStatus.IN_PROGRESS,
        startDate: "2024-03-01",
        endDate: null,
      }),
    ]);
    expect(item.candidate.languages).toEqual(
      expect.arrayContaining([
        { name: "Inglês", level: LanguageLevel.FLUENT },
        { name: "Espanhol", level: LanguageLevel.INTERMEDIATE },
      ]),
    );
    expect(item.candidate.skills).toEqual(
      expect.arrayContaining(["TypeScript", "SQL"]),
    );
    expect(item.candidate.experiences).toEqual([
      expect.objectContaining({
        company: "ONG Exemplo",
        role: "Monitora",
        startDate: "2023-01-01",
        endDate: null,
        description: "Apoio em aulas de programação",
      }),
    ]);
    expect(item.candidate.certifications).toEqual([
      expect.objectContaining({
        name: "AWS Cloud Practitioner",
        issuer: "AWS",
        issuedAt: "2025-05-10",
        expiresAt: null,
        credentialUrl: "https://www.credly.com/badges/exemplo",
      }),
    ]);

    assertNoSensitiveCandidateData(
      response.body,
      "39053344705",
      "2000-01-01",
    );
  });

  it("vaga sem candidaturas devolve lista vazia", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const auth = await loginResponsible(responsible.email);

    const response = await listVacancyApplications(vacancy.id, auth.token);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
  });

  it("vaga ou candidatura inexistente responde 404; UUID malformado responde 400", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const auth = await loginResponsible(responsible.email);
    const missingId = "00000000-0000-4000-8000-000000000000";

    await listVacancyApplications(missingId, auth.token).expect(404);
    await updateApplicationSituation(
      vacancy.id,
      missingId,
      auth.token,
      { situation: ApplicationSituation.INTERVIEW },
    ).expect(404);
    await listVacancyApplications("nao-uuid", auth.token).expect(400);
    await updateApplicationSituation(
      vacancy.id,
      "nao-uuid",
      auth.token,
      { situation: ApplicationSituation.INTERVIEW },
    ).expect(400);
  });
});

describe("posse do anunciante", () => {
  it("vaga de outro anunciante responde 403 na listagem e na mudança de situação", async () => {
    const own = await setupVacancy(
      {},
      { document: "11222333000181", displayName: "Empresa A" },
    );
    const other = await setupVacancy(
      {},
      { document: "04252011000110", displayName: "Empresa B" },
    );
    const application = await createApplication(own.vacancy.id);
    const otherAuth = await loginResponsible(other.responsible.email);

    const list = await listVacancyApplications(
      own.vacancy.id,
      otherAuth.token,
    );
    const update = await updateApplicationSituation(
      own.vacancy.id,
      application.applicationId,
      otherAuth.token,
      { situation: ApplicationSituation.INTERVIEW },
    );

    expect(list.status).toBe(403);
    expect(update.status).toBe(403);

    const stored = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: application.applicationId });
    expect(stored.situation).toBe(ApplicationSituation.UNDER_REVIEW);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count({
        where: { applicationId: application.applicationId },
      }),
    ).toBe(0);
  });

  it("candidatura de outra vaga do mesmo anunciante não é alcançada (404)", async () => {
    const { advertiser, responsible, vacancy } = await setupVacancy();
    const otherVacancy = await createOpenVacancy(
      advertiser.id,
      responsible.id,
    );
    const application = await createApplication(vacancy.id);
    const auth = await loginResponsible(responsible.email);

    const response = await updateApplicationSituation(
      otherVacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.INTERVIEW },
    );

    expect(response.status).toBe(404);

    const stored = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: application.applicationId });
    expect(stored.situation).toBe(ApplicationSituation.UNDER_REVIEW);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count({
        where: { applicationId: application.applicationId },
      }),
    ).toBe(0);
  });
});

describe("RF26 / RN-C6 — transições, observação e histórico", () => {
  it("entrevista e aprovação gravam autor/data, preservam observação omitida e aparecem para o candidato", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const application = await createApplication(vacancy.id);
    const auth = await loginResponsible(responsible.email);

    const interview = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      {
        situation: ApplicationSituation.INTERVIEW,
        note: "Entrevista às 14h na recepção",
      },
    );

    expect(interview.status).toBe(200);
    expect(interview.body.data).toMatchObject({
      situation: ApplicationSituation.INTERVIEW,
      note: "Entrevista às 14h na recepção",
    });
    expect(interview.body.data.history).toHaveLength(1);
    expect(interview.body.data.history[0]).toMatchObject({
      previousSituation: ApplicationSituation.UNDER_REVIEW,
      newSituation: ApplicationSituation.INTERVIEW,
      changedBy: {
        id: responsible.id,
        role: AccountRole.RESPONSIBLE,
      },
      note: "Entrevista às 14h na recepção",
    });
    expect(
      Number.isNaN(
        Date.parse(interview.body.data.history[0].changedAt),
      ),
    ).toBe(false);
    assertNoSensitiveCandidateData(
      interview.body,
      application.student.cpf,
      application.student.birthDate,
    );

    const candidateView = await ctx.request
      .get(`${STUDENT_APPLICATIONS}/${application.applicationId}`)
      .set(authHeader(application.token));
    expect(candidateView.status).toBe(200);
    expect(candidateView.body.data).toMatchObject({
      situation: ApplicationSituation.INTERVIEW,
      note: "Entrevista às 14h na recepção",
    });
    expect(candidateView.body.data.history).toHaveLength(1);

    const approved = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.APPROVED },
    );

    expect(approved.status).toBe(200);
    expect(approved.body.data.situation).toBe(
      ApplicationSituation.APPROVED,
    );
    // Omitir `note` preserva a observação atual; não a apaga.
    expect(approved.body.data.note).toBe(
      "Entrevista às 14h na recepção",
    );
    expect(approved.body.data.history).toHaveLength(2);
    expect(approved.body.data.history[1]).toMatchObject({
      previousSituation: ApplicationSituation.INTERVIEW,
      newSituation: ApplicationSituation.APPROVED,
      changedBy: {
        id: responsible.id,
        role: AccountRole.RESPONSIBLE,
      },
      note: null,
    });
    assertNoSensitiveCandidateData(
      approved.body,
      application.student.cpf,
      application.student.birthDate,
    );

    const afterFinal = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.REJECTED },
    );
    expect(afterFinal.status).toBe(409);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count({
        where: { applicationId: application.applicationId },
      }),
    ).toBe(2);
  });

  it("transição fora da ordem responde 409 e não grava histórico", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const application = await createApplication(vacancy.id);
    const auth = await loginResponsible(responsible.email);

    const response = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.APPROVED },
    );

    expect(response.status).toBe(409);
    const stored = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: application.applicationId });
    expect(stored.situation).toBe(ApplicationSituation.UNDER_REVIEW);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count({
        where: { applicationId: application.applicationId },
      }),
    ).toBe(0);
  });

  it("só o candidato cancela: anunciante recebe 400 em cancelada e não muda situação final", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const application = await createApplication(vacancy.id);
    const auth = await loginResponsible(responsible.email);

    await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.INTERVIEW },
    ).expect(200);

    const forbidden = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.CANCELLED },
    );
    expect(forbidden.status).toBe(400);

    const cancelled = await ctx.request
      .post(`${STUDENT_APPLICATIONS}/${application.applicationId}/cancel`)
      .set(authHeader(application.token));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.situation).toBe(
      ApplicationSituation.CANCELLED,
    );
    expect(cancelled.body.data.history).toHaveLength(2);
    expect(cancelled.body.data.history[1]).toMatchObject({
      previousSituation: ApplicationSituation.INTERVIEW,
      newSituation: ApplicationSituation.CANCELLED,
      changedBy: {
        id: application.student.id,
        role: AccountRole.STUDENT,
      },
    });

    const afterCancel = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.APPROVED },
    );
    expect(afterCancel.status).toBe(409);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count({
        where: { applicationId: application.applicationId },
      }),
    ).toBe(2);
  });

  it("recusa campos desconhecidos e observação longa demais", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const application = await createApplication(vacancy.id);
    const auth = await loginResponsible(responsible.email);

    const extra = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      {
        situation: ApplicationSituation.INTERVIEW,
        extra: true,
      },
    );
    const longNote = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      {
        situation: ApplicationSituation.INTERVIEW,
        note: "x".repeat(2001),
      },
    );

    expect(extra.status).toBe(400);
    expect(longNote.status).toBe(400);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count(),
    ).toBe(0);
  });
});

describe("RN-C7 — limite de aprovados por número de posições", () => {
  async function setupTwoInterviews() {
    const { responsible, vacancy } = await setupVacancy({ positions: 1 });
    const first = await createApplication(vacancy.id);
    const second = await createApplication(vacancy.id, {
      cpf: "52998224725",
    });
    const auth = await loginResponsible(responsible.email);

    await updateApplicationSituation(
      vacancy.id,
      first.applicationId,
      auth.token,
      { situation: ApplicationSituation.INTERVIEW },
    ).expect(200);
    await updateApplicationSituation(
      vacancy.id,
      second.applicationId,
      auth.token,
      { situation: ApplicationSituation.INTERVIEW },
    ).expect(200);

    return { responsible, vacancy, first, second, auth };
  }

  it("aprovar além das posições responde 409 e não altera a segunda candidatura", async () => {
    const { vacancy, first, second, auth } = await setupTwoInterviews();

    await updateApplicationSituation(
      vacancy.id,
      first.applicationId,
      auth.token,
      { situation: ApplicationSituation.APPROVED },
    ).expect(200);

    const overflow = await updateApplicationSituation(
      vacancy.id,
      second.applicationId,
      auth.token,
      { situation: ApplicationSituation.APPROVED },
    );

    expect(overflow.status).toBe(409);
    const secondStored = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: second.applicationId });
    expect(secondStored.situation).toBe(
      ApplicationSituation.INTERVIEW,
    );
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count({
        where: { applicationId: second.applicationId },
      }),
    ).toBe(1);
    expect(
      await ctx.dataSource.getRepository(Application).count({
        where: {
          vacancyId: vacancy.id,
          situation: ApplicationSituation.APPROVED,
        },
      }),
    ).toBe(1);
  });

  it("duas aprovações simultâneas pela API: uma 200, outra 409", async () => {
    const { vacancy, first, second, auth } = await setupTwoInterviews();

    const responses = await Promise.all([
      updateApplicationSituation(
        vacancy.id,
        first.applicationId,
        auth.token,
        { situation: ApplicationSituation.APPROVED },
      ),
      updateApplicationSituation(
        vacancy.id,
        second.applicationId,
        auth.token,
        { situation: ApplicationSituation.APPROVED },
      ),
    ]);

    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
    expect(
      await ctx.dataSource.getRepository(Application).count({
        where: {
          vacancyId: vacancy.id,
          situation: ApplicationSituation.APPROVED,
        },
      }),
    ).toBe(1);
  });

  it("duas transações concorrentes no repositório: só uma aprova", async () => {
    const { responsible, vacancy, first, second } =
      await setupTwoInterviews();
    const repository = new ApplicationRepository(
      ctx.dataSource.getRepository(Application),
    );

    const outcomes = await Promise.all([
      repository.transition(first.applicationId, {
        nextSituation: ApplicationSituation.APPROVED,
        advertiserId: responsible.advertiserId,
        vacancyId: vacancy.id,
        actor: {
          accountId: responsible.id,
          role: AccountRole.RESPONSIBLE,
        },
        now: new Date(),
      }),
      repository.transition(second.applicationId, {
        nextSituation: ApplicationSituation.APPROVED,
        advertiserId: responsible.advertiserId,
        vacancyId: vacancy.id,
        actor: {
          accountId: responsible.id,
          role: AccountRole.RESPONSIBLE,
        },
        now: new Date(),
      }),
    ]);

    expect(outcomes.map((o) => o.status).sort()).toEqual([
      "positions_filled",
      "updated",
    ]);
    expect(
      await ctx.dataSource.getRepository(Application).count({
        where: {
          vacancyId: vacancy.id,
          situation: ApplicationSituation.APPROVED,
        },
      }),
    ).toBe(1);
  });
});

describe("rotas do anunciante — autenticação e perfil", () => {
  it("exige responsável: 401 sem token, 403 com candidato e 200 com o próprio responsável", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const application = await createApplication(vacancy.id);
    const auth = await loginResponsible(responsible.email);

    await ctx.request
      .get(`/api/v1/vacancies/${vacancy.id}/applications`)
      .expect(401);
    await ctx.request
      .patch(
        `/api/v1/vacancies/${vacancy.id}/applications/${application.applicationId}`,
      )
      .send({ situation: ApplicationSituation.INTERVIEW })
      .expect(401);

    await ctx.request
      .get(`/api/v1/vacancies/${vacancy.id}/applications`)
      .set(authHeader(application.token))
      .expect(403);
    await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      application.token,
      { situation: ApplicationSituation.INTERVIEW },
    ).expect(403);

    const ownList = await listVacancyApplications(
      vacancy.id,
      auth.token,
    );
    expect(ownList.status).toBe(200);
    expect(ownList.body.data).toHaveLength(1);

    const ownUpdate = await updateApplicationSituation(
      vacancy.id,
      application.applicationId,
      auth.token,
      { situation: ApplicationSituation.INTERVIEW },
    );
    expect(ownUpdate.status).toBe(200);
  });
});
