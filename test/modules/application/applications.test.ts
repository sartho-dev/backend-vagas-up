// POR QUE EXISTE: candidatar-se é o ponto em que escolaridade, formação,
// idade, estado da vaga e unicidade se encontram. Cada uma dessas regras
// (RN-C3 a RN-C5, RN-VG9) protege uma coisa diferente: acesso ao processo,
// vínculo legal do estágio, elegibilidade etária e um histórico por vaga.
// Os testes de cancelamento e acompanhamento fecham a RF16/RF17 e a RN-C6,
// inclusive a separação entre quem cancela (candidato) e quem avalia
// (anunciante).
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
import { config } from "@/shared/config";
import {
  EducationLevel,
} from "@/modules/student/types/StudentEnums";
import { FormationStatus } from "@/modules/formation/types/FormationEnums";
import { Formation } from "@/modules/formation/schema/Formation.schema";
import { Student } from "@/modules/student/schema/Student.schema";
import { Vacancy } from "@/modules/vacancy/schema/Vacancy.schema";
import { VacancySituation } from "@/modules/vacancy/types/VacancyEnums";
import { VacancyType } from "@/shared/types/VacancyType";
import { Application } from "@/modules/application/schema/Application.schema";
import { ApplicationHistory } from "@/modules/application/schema/ApplicationHistory.schema";
import { ApplicationSituation } from "@/modules/application/types/ApplicationEnums";
import { ApplicationRepository } from "@/modules/application/repository/ApplicationRepository";
import { AccountRole } from "@/modules/auth/types/AccountRole";

let ctx: TestContext;

const APPLICATIONS = "/api/v1/students/me/applications";
const DAY_MS = 24 * 60 * 60 * 1000;

function futureDate(days = 30): Date {
  return new Date(Date.now() + days * DAY_MS);
}

// Data de nascimento de quem faz `years` exatamente hoje no fuso de negócio
// (mesma técnica de candidate-v49.test.ts para não depender do fuso da máquina).
function birthDateForAge(years: number): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y - years, m - 1, d)).toISOString().slice(0, 10);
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
    slug: `vaga-candidatura-${Date.now()}-${slugSeq}`,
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

async function createApplicant(
  overrides: Partial<Student> & { phoneNumbers?: string[] } = {},
) {
  const student = await createStudent(ctx.dataSource, ctx.hasher, {
    educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    birthDate: "2000-01-01",
    ...overrides,
  });
  const auth = await loginAs(ctx, student.email, DEFAULT_PASSWORD);
  return { student, token: auth.token };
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

function postApplication(token: string, body: Record<string, unknown>) {
  return ctx.request
    .post(APPLICATIONS)
    .set(authHeader(token))
    .send(body);
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
});

describe("RF15 — candidatar-se", () => {
  it("cria a candidatura em em_analise e devolve vaga e anunciante", async () => {
    const { advertiser, vacancy } = await setupVacancy(
      {
        title: "Estágio em dados",
        city: "Dourados",
      },
      { displayName: "Empresa Alvo" },
    );
    const { student, token } = await createApplicant();
    await addFormation(student.id);

    const response = await postApplication(token, { vacancyId: vacancy.id });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe("success");
    expect(response.body.data).toMatchObject({
      vacancyId: vacancy.id,
      vacancyTitle: "Estágio em dados",
      vacancyType: VacancyType.INTERNSHIP,
      vacancyCity: "Dourados",
      advertiserName: advertiser.displayName,
      situation: ApplicationSituation.UNDER_REVIEW,
      note: null,
      history: [],
    });
    expect(Number.isNaN(Date.parse(response.body.data.createdAt))).toBe(false);

    const applications = await ctx.dataSource
      .getRepository(Application)
      .count({ where: { vacancyId: vacancy.id, studentId: student.id } });
    const history = await ctx.dataSource
      .getRepository(ApplicationHistory)
      .count();
    expect(applications).toBe(1);
    expect(history).toBe(0);
  });

  it("recusa vaga em rascunho, vencida ou com prazo de candidatura encerrado", async () => {
    const { advertiser, responsible } = await createAdvertiser(
      ctx.dataSource,
      ctx.hasher,
    );
    const { token } = await createApplicant();

    const draft = await createOpenVacancy(advertiser.id, responsible.id, {
      situation: VacancySituation.DRAFT,
    });
    const expired = await createOpenVacancy(advertiser.id, responsible.id, {
      expiresAt: new Date(Date.now() - 1000),
    });
    const deadlinePassed = await createOpenVacancy(
      advertiser.id,
      responsible.id,
      { deadline: new Date(Date.now() - 1000) },
    );

    for (const vacancy of [draft, expired, deadlinePassed]) {
      const response = await postApplication(token, { vacancyId: vacancy.id });
      expect(response.status).toBe(409);
      expect(response.body.status).toBe("error");
    }

    expect(
      await ctx.dataSource.getRepository(Application).count(),
    ).toBe(0);
  });

  it("recusa vaga inexistente com 404", async () => {
    const { token } = await createApplicant();

    const response = await postApplication(token, {
      vacancyId: "00000000-0000-4000-8000-000000000000",
    });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Vaga não encontrada");
  });

  it("valida o corpo com Zod estrito: só vacancyId é aceito", async () => {
    const { vacancy } = await setupVacancy();
    const { token } = await createApplicant();

    const extraField = await postApplication(token, {
      vacancyId: vacancy.id,
      situation: ApplicationSituation.APPROVED,
    });
    const missing = await postApplication(token, {});
    const malformed = await postApplication(token, { vacancyId: "nao-uuid" });

    expect(extraField.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(malformed.status).toBe(400);
  });

  it("RN-C3: bloqueia escolaridade abaixo da mínima da vaga", async () => {
    const { vacancy } = await setupVacancy({
      type: VacancyType.EMPLOYMENT,
      minEducation: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    });
    const { token } = await createApplicant({
      educationLevel: EducationLevel.HIGH_SCHOOL_COMPLETE,
    });

    const response = await postApplication(token, { vacancyId: vacancy.id });

    expect(response.status).toBe(403);
    expect(response.body.message).toContain("escolaridade");
  });

  it("RN-C3: aceita escolaridade superior à mínima", async () => {
    const { vacancy } = await setupVacancy({
      type: VacancyType.EMPLOYMENT,
      minEducation: EducationLevel.HIGH_SCHOOL_COMPLETE,
    });
    const { token } = await createApplicant({
      educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    });

    const response = await postApplication(token, { vacancyId: vacancy.id });

    expect(response.status).toBe(201);
  });

  it("RN-C4: estágio sem formação em andamento é bloqueado", async () => {
    const { vacancy } = await setupVacancy();
    const { token } = await createApplicant();

    const response = await postApplication(token, { vacancyId: vacancy.id });

    expect(response.status).toBe(403);
    expect(response.body.message).toContain("formação em andamento");
  });

  it("RN-C4: formação concluída não conta como em andamento", async () => {
    const { vacancy } = await setupVacancy();
    const { student, token } = await createApplicant();
    await addFormation(student.id, {
      status: FormationStatus.COMPLETED,
      endDate: "2025-12-01",
    });

    const response = await postApplication(token, { vacancyId: vacancy.id });

    expect(response.status).toBe(403);
  });

  it("RN-C4: com curso exigido, exige formação em andamento naquele curso", async () => {
    const courseA = await createCourse(ctx.dataSource, { name: "Sistemas" });
    const courseB = await createCourse(ctx.dataSource, { name: "Direito" });
    const { vacancy } = await setupVacancy({ courseId: courseA.id });
    const { student, token } = await createApplicant();
    await addFormation(student.id, { courseId: courseB.id });

    const blocked = await postApplication(token, { vacancyId: vacancy.id });

    expect(blocked.status).toBe(403);
    expect(blocked.body.message).toContain("curso indicado");

    await addFormation(student.id, { courseId: courseA.id });
    const accepted = await postApplication(token, { vacancyId: vacancy.id });

    expect(accepted.status).toBe(201);
  });

  // RN-VG9: a vaga não define faixa etária; os limites vêm da lei e são
  // conferidos no momento da candidatura.
  const ageCases: Array<
    [string, VacancyType, boolean, number, number]
  > = [
    ["jovem aprendiz recusa 13 anos", VacancyType.APPRENTICE, false, 13, 403],
    ["jovem aprendiz aceita 14 anos", VacancyType.APPRENTICE, false, 14, 201],
    ["jovem aprendiz aceita 24 anos", VacancyType.APPRENTICE, false, 24, 201],
    ["jovem aprendiz recusa 25 anos", VacancyType.APPRENTICE, false, 25, 403],
    ["emprego recusa 15 anos", VacancyType.EMPLOYMENT, false, 15, 403],
    ["emprego aceita 16 anos", VacancyType.EMPLOYMENT, false, 16, 201],
    ["exigeAdult recusa 17 anos", VacancyType.EMPLOYMENT, true, 17, 403],
    ["exigeAdult aceita 18 anos", VacancyType.EMPLOYMENT, true, 18, 201],
  ];

  it.each(ageCases)(
    "RN-VG9: %s",
    async (_label, type, requiresAdult, age, expectedStatus) => {
      const { vacancy } = await setupVacancy({
        type,
        requiresAdult,
        minEducation: EducationLevel.FUNDAMENTAL_INCOMPLETE,
        workHours: type === VacancyType.APPRENTICE ? 6 : 30,
      });
      const { token } = await createApplicant({
        birthDate: birthDateForAge(age),
      });

      const response = await postApplication(token, {
        vacancyId: vacancy.id,
      });

      expect(response.status).toBe(expectedStatus);
    },
  );
});

describe("RN-C5 — uma candidatura por vaga", () => {
  it("recusa segunda candidatura mesmo depois de cancelar", async () => {
    const { vacancy } = await setupVacancy();
    const { student, token } = await createApplicant();
    await addFormation(student.id);

    const first = await postApplication(token, { vacancyId: vacancy.id });
    expect(first.status).toBe(201);

    await ctx.request
      .post(`${APPLICATIONS}/${first.body.data.id}/cancel`)
      .set(authHeader(token))
      .expect(200);

    const second = await postApplication(token, { vacancyId: vacancy.id });

    expect(second.status).toBe(409);
    expect(second.body.message).toBe("Você já se candidatou a esta vaga");

    expect(
      await ctx.dataSource.getRepository(Application).count({
        where: { vacancyId: vacancy.id, studentId: student.id },
      }),
    ).toBe(1);
  });

  it("duas candidaturas simultâneas: uma vence e a outra recebe 409, nunca 500", async () => {
    const { vacancy } = await setupVacancy();
    const { student, token } = await createApplicant();
    await addFormation(student.id);

    const responses = await Promise.all([
      postApplication(token, { vacancyId: vacancy.id }),
      postApplication(token, { vacancyId: vacancy.id }),
    ]);

    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    expect(
      await ctx.dataSource.getRepository(Application).count({
        where: { vacancyId: vacancy.id },
      }),
    ).toBe(1);
  });
});

describe("candidatura concorrente com o encerramento da vaga", () => {
  it("candidatura que espera o encerramento recebe 409 e não fica em análise numa vaga encerrada", async () => {
    const { vacancy } = await setupVacancy();
    const { student, token } = await createApplicant();
    await addFormation(student.id);

    // Simula um encerramento em andamento: trava a vaga numa transação
    // aberta, como fazem o encerramento do anunciante e a denúncia
    // procedente.
    const runner = ctx.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      await runner.query(
        `SELECT id FROM "vacancies" WHERE id = $1 FOR UPDATE`,
        [vacancy.id],
      );

      // A candidatura lê a vaga como aberta (leitura sem lock no service) e
      // fica bloqueada no lock do repositório.
      const pending = postApplication(token, { vacancyId: vacancy.id }).then(
        (res) => res,
      );
      await new Promise((resolve) => setTimeout(resolve, 300));

      await runner.query(
        `UPDATE "vacancies" SET situation = $1 WHERE id = $2`,
        [VacancySituation.CLOSED, vacancy.id],
      );
      await runner.commitTransaction();

      const res = await pending;
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(
        "Esta vaga não está aberta para candidaturas",
      );
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }

    expect(
      await ctx.dataSource.getRepository(Application).count({
        where: { vacancyId: vacancy.id },
      }),
    ).toBe(0);
  });
});

describe("RF16/RF17 — cancelar e acompanhar candidaturas", () => {
  it("cancelar grava situação final e histórico com autor e data", async () => {
    const { vacancy } = await setupVacancy();
    const { student, token } = await createApplicant();
    await addFormation(student.id);

    const created = await postApplication(token, { vacancyId: vacancy.id });
    const response = await ctx.request
      .post(`${APPLICATIONS}/${created.body.data.id}/cancel`)
      .set(authHeader(token));

    expect(response.status).toBe(200);
    expect(response.body.data.situation).toBe(
      ApplicationSituation.CANCELLED,
    );
    expect(response.body.data.history).toHaveLength(1);
    expect(response.body.data.history[0]).toMatchObject({
      previousSituation: ApplicationSituation.UNDER_REVIEW,
      newSituation: ApplicationSituation.CANCELLED,
      changedBy: { id: student.id, role: AccountRole.STUDENT },
      note: null,
    });
    expect(
      Number.isNaN(
        Date.parse(response.body.data.history[0].changedAt),
      ),
    ).toBe(false);

    const stored = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: created.body.data.id });
    expect(stored.situation).toBe(ApplicationSituation.CANCELLED);
  });

  it("cancelar em situação final responde 409 e não cria histórico extra", async () => {
    const { vacancy } = await setupVacancy();
    const { student, token } = await createApplicant();
    await addFormation(student.id);
    const created = await postApplication(token, { vacancyId: vacancy.id });

    await ctx.request
      .post(`${APPLICATIONS}/${created.body.data.id}/cancel`)
      .set(authHeader(token))
      .expect(200);
    const second = await ctx.request
      .post(`${APPLICATIONS}/${created.body.data.id}/cancel`)
      .set(authHeader(token));

    expect(second.status).toBe(409);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count({
        where: { applicationId: created.body.data.id },
      }),
    ).toBe(1);
  });

  it("candidato não lê nem cancela candidatura de outro candidato", async () => {
    const { vacancy } = await setupVacancy();
    const owner = await createApplicant();
    const other = await createApplicant({
      cpf: "52998224725",
      email: "outro@test.local",
    });
    await addFormation(owner.student.id);
    const created = await postApplication(owner.token, {
      vacancyId: vacancy.id,
    });

    const read = await ctx.request
      .get(`${APPLICATIONS}/${created.body.data.id}`)
      .set(authHeader(other.token));
    const cancel = await ctx.request
      .post(`${APPLICATIONS}/${created.body.data.id}/cancel`)
      .set(authHeader(other.token));

    expect(read.status).toBe(404);
    expect(cancel.status).toBe(404);

    const stored = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: created.body.data.id });
    expect(stored.situation).toBe(ApplicationSituation.UNDER_REVIEW);
    expect(
      await ctx.dataSource.getRepository(ApplicationHistory).count(),
    ).toBe(0);
  });

  it("lista apenas as próprias candidaturas e mostra observação e histórico", async () => {
    const { advertiser, responsible } = await createAdvertiser(
      ctx.dataSource,
      ctx.hasher,
    );
    const vacancy1 = await createOpenVacancy(
      advertiser.id,
      responsible.id,
    );
    const vacancy2 = await createOpenVacancy(
      advertiser.id,
      responsible.id,
    );
    const applicant = await createApplicant();
    const other = await createApplicant({
      cpf: "52998224725",
      email: "outro@test.local",
    });
    await addFormation(applicant.student.id);
    await addFormation(other.student.id);

    const app1 = await postApplication(applicant.token, {
      vacancyId: vacancy1.id,
    });
    await postApplication(applicant.token, { vacancyId: vacancy2.id });
    const appOther = await postApplication(other.token, {
      vacancyId: vacancy1.id,
    });
    expect(app1.status).toBe(201);
    expect(appOther.status).toBe(201);

    const responsibleAuth = await loginAs(
      ctx,
      responsible.email,
      DEFAULT_PASSWORD,
    );
    await ctx.request
      .patch(
        `/api/v1/vacancies/${vacancy1.id}/applications/${app1.body.data.id}`,
      )
      .set(authHeader(responsibleAuth.token))
      .send({
        situation: ApplicationSituation.INTERVIEW,
        note: "Levar documento com foto",
      })
      .expect(200);

    const list = await ctx.request
      .get(APPLICATIONS)
      .set(authHeader(applicant.token));

    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    expect(
      list.body.data.some(
        (application: { id: string }) => application.id === appOther.body.data.id,
      ),
    ).toBe(false);

    const seen = list.body.data.find(
      (application: { id: string }) =>
        application.id === app1.body.data.id,
    );
    expect(seen).toMatchObject({
      situation: ApplicationSituation.INTERVIEW,
      note: "Levar documento com foto",
    });
    expect(seen.history).toHaveLength(1);
    expect(seen.history[0]).toMatchObject({
      previousSituation: ApplicationSituation.UNDER_REVIEW,
      newSituation: ApplicationSituation.INTERVIEW,
      changedBy: { id: responsible.id, role: AccountRole.RESPONSIBLE },
      note: "Levar documento com foto",
    });

    const detail = await ctx.request
      .get(`${APPLICATIONS}/${app1.body.data.id}`)
      .set(authHeader(applicant.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.note).toBe("Levar documento com foto");
    expect(detail.body.data.history).toHaveLength(1);

    const otherDetail = await ctx.request
      .get(`${APPLICATIONS}/${appOther.body.data.id}`)
      .set(authHeader(applicant.token));
    expect(otherDetail.status).toBe(404);
  });

  it("ação do sistema grava histórico com changedBy nulo (RN-C6, vazio = sistema)", async () => {
    const { vacancy } = await setupVacancy();
    const { student, token } = await createApplicant();
    await addFormation(student.id);
    const created = await postApplication(token, { vacancyId: vacancy.id });

    const repository = new ApplicationRepository(
      ctx.dataSource.getRepository(Application),
    );
    const outcome = await repository.transition(created.body.data.id, {
      nextSituation: ApplicationSituation.CANCELLED,
      actor: null,
      now: new Date(),
    });

    expect(outcome.status).toBe("updated");

    const detail = await ctx.request
      .get(`${APPLICATIONS}/${created.body.data.id}`)
      .set(authHeader(token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.situation).toBe(
      ApplicationSituation.CANCELLED,
    );
    expect(detail.body.data.history).toHaveLength(1);
    expect(detail.body.data.history[0].changedBy).toBeNull();
  });

  it("rotas do candidato respondem 401 sem token, 403 para outro perfil e 200 com token de candidato", async () => {
    const { responsible, vacancy } = await setupVacancy();
    const { token } = await createApplicant();
    const responsibleAuth = await loginAs(
      ctx,
      responsible.email,
      DEFAULT_PASSWORD,
    );
    const missingId = "00000000-0000-4000-8000-000000000000";

    await ctx.request.get(APPLICATIONS).expect(401);
    await ctx.request.post(APPLICATIONS).send({}).expect(401);
    await ctx.request.get(`${APPLICATIONS}/${missingId}`).expect(401);
    await ctx.request
      .post(`${APPLICATIONS}/${missingId}/cancel`)
      .expect(401);

    await ctx.request
      .get(APPLICATIONS)
      .set(authHeader(responsibleAuth.token))
      .expect(403);
    await ctx.request
      .post(APPLICATIONS)
      .set(authHeader(responsibleAuth.token))
      .send({ vacancyId: vacancy.id })
      .expect(403);
    await ctx.request
      .get(`${APPLICATIONS}/${missingId}`)
      .set(authHeader(responsibleAuth.token))
      .expect(403);
    await ctx.request
      .post(`${APPLICATIONS}/${missingId}/cancel`)
      .set(authHeader(responsibleAuth.token))
      .expect(403);

    const ownList = await ctx.request
      .get(APPLICATIONS)
      .set(authHeader(token));
    expect(ownList.status).toBe(200);
    expect(ownList.body.data).toEqual([]);
  });
});

