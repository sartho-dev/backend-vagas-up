// POR QUE EXISTE: denúncia é o único canal pelo qual qualquer usuário logado
// pode tirar uma vaga do ar antes do julgamento do administrador. A RN-V7
// depende de contar denúncias de usuários DIFERENTES sob concorrência, a
// RN-V8 de o julgamento resolver todas as denúncias abertas e encerrar a vaga
// cancelando candidaturas em andamento, e o denunciante nunca pode aparecer
// para o anunciante.
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import {
  createTestContext,
  TestContext,
  loginAs,
  authHeader,
} from "../../utils/app";
import { truncateAll } from "../../setup/truncate";
import {
  createAdmin,
  createAdvertiser,
  createStudent,
  createVacancy,
  DEFAULT_PASSWORD,
} from "../../utils/fixtures";
import { VerificationStatus } from "@/modules/advertiser/types/AdvertiserEnums";
import {
  VacancyModality,
  VacancySituation,
} from "@/modules/vacancy/types/VacancyEnums";
import { VacancyType } from "@/shared/types/VacancyType";
import { Vacancy } from "@/modules/vacancy/schema/Vacancy.schema";
import { Advertiser } from "@/modules/advertiser/schema/Advertiser.schema";
import { Report } from "@/modules/report/schema/Report.schema";
import {
  ReportDecision,
  ReportReason,
  ReportSituation,
} from "@/modules/report/types/ReportEnums";
import { Application } from "@/modules/application/schema/Application.schema";
import { ApplicationHistory } from "@/modules/application/schema/ApplicationHistory.schema";
import { ApplicationSituation } from "@/modules/application/types/ApplicationEnums";
import { EducationLevel } from "@/modules/student/types/StudentEnums";
import { Formation } from "@/modules/formation/schema/Formation.schema";
import { FormationStatus } from "@/modules/formation/types/FormationEnums";
import { AccountRole } from "@/modules/auth/types/AccountRole";

let ctx: TestContext;
let adminId: string;
let adminJwt: string;
let advertiser: Advertiser;
let responsibleId: string;
let responsibleJwt: string;
let cpfSeq = 0;

const REPORTS = "/api/v1/reports";
const ADMIN_REPORTS = "/api/v1/admin/reports";
const PUBLIC_VACANCIES = "/api/v1/public/vacancies";
const VACANCIES = "/api/v1/vacancies";
const STUDENT_APPLICATIONS = "/api/v1/students/me/applications";
const DAY_MS = 24 * 60 * 60 * 1000;
let slugSeq = 0;

async function createLoggedStudent() {
  cpfSeq += 1;
  const student = await createStudent(ctx.dataSource, ctx.hasher, {
    cpf: String(39053344705 + cpfSeq),
    email: `report_student_${Date.now()}_${cpfSeq}@test.local`,
  });
  const auth = await loginAs(ctx, student.email, DEFAULT_PASSWORD);
  return { student, token: auth.token };
}

async function addFormation(studentId: string) {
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
    }),
  );
}

async function createApplicant() {
  cpfSeq += 1;
  const student = await createStudent(ctx.dataSource, ctx.hasher, {
    cpf: String(52998224725 + cpfSeq),
    email: `applicant_${Date.now()}_${cpfSeq}@test.local`,
    educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    birthDate: "2000-01-01",
  });
  await addFormation(student.id);
  const auth = await loginAs(ctx, student.email, DEFAULT_PASSWORD);
  return { student, token: auth.token };
}

async function createOpenVacancy(
  overrides: Partial<Vacancy> = {},
): Promise<Vacancy> {
  slugSeq += 1;
  return await createVacancy(
    ctx.dataSource,
    advertiser.id,
    responsibleId,
    {
      situation: VacancySituation.OPEN,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY_MS),
      slug: `vaga-denuncia-${Date.now()}-${slugSeq}`,
      title: "Estágio em atendimento",
      description:
        "Vaga de estágio para atendimento ao cliente, das 13h às 19h.",
      modality: VacancyModality.ON_SITE,
      city: "Campo Grande",
      workHours: 30,
      minEducation: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      free: true,
      value: 0,
      ...overrides,
    },
  );
}

function reportVacancy(
  token: string,
  vacancyId: string,
  overrides: Record<string, unknown> = {},
) {
  return ctx.request
    .post(REPORTS)
    .set(authHeader(token))
    .send({
      vacancyId,
      reason: ReportReason.MONEY,
      description: "Pediram taxa de inscrição por PIX.",
      ...overrides,
    });
}

async function reportByNewStudent(vacancyId: string) {
  const { token } = await createLoggedStudent();
  const res = await reportVacancy(token, vacancyId);
  expect(res.status).toBe(201);
  return res;
}

async function suspendByThreeReports(vacancy: Vacancy) {
  for (let i = 0; i < 3; i += 1) {
    await reportByNewStudent(vacancy.id);
  }
  const updated = await ctx.dataSource
    .getRepository(Vacancy)
    .findOneByOrFail({ id: vacancy.id });
  expect(updated.situation).toBe(VacancySituation.SUSPENDED);
  return updated;
}

function judge(
  vacancyId: string,
  body: Record<string, unknown>,
  token = adminJwt,
) {
  return ctx.request
    .post(`${ADMIN_REPORTS}/${vacancyId}/judge`)
    .set(authHeader(token))
    .send(body);
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
  const admin = await createAdmin(ctx.dataSource, ctx.hasher);
  adminId = admin.id;
  adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;

  const created = await createAdvertiser(ctx.dataSource, ctx.hasher, {
    verification: VerificationStatus.VERIFIED,
    email: `resp_${Date.now()}@test.local`,
  });
  advertiser = created.advertiser;
  responsibleId = created.responsible.id;
  responsibleJwt = (
    await loginAs(ctx, created.responsible.email, DEFAULT_PASSWORD)
  ).token;
});

describe("RF31 — registrar denúncia", () => {
  it("candidato denuncia uma vez e devolve a denúncia aberta", async () => {
    const vacancy = await createOpenVacancy();
    const { student, token } = await createLoggedStudent();

    const res = await reportVacancy(token, vacancy.id, {
      reason: ReportReason.FAKE,
      description: "  A vaga não existe.  ",
    }).expect(201);

    expect(res.body.status).toBe("success");
    expect(res.body.data).toMatchObject({
      vacancyId: vacancy.id,
      reason: ReportReason.FAKE,
      description: "A vaga não existe.",
      situation: ReportSituation.OPEN,
      resolvedBy: null,
      resolvedAt: null,
    });
    expect(Number.isNaN(Date.parse(res.body.data.createdAt))).toBe(false);

    const stored = await ctx.dataSource
      .getRepository(Report)
      .findOneByOrFail({ id: res.body.data.id });
    expect(stored).toMatchObject({
      vacancyId: vacancy.id,
      reporterId: student.id,
      reporterRole: AccountRole.STUDENT,
      situation: ReportSituation.OPEN,
      resolvedBy: null,
      resolvedAt: null,
    });
  });

  it("segunda denúncia do mesmo usuário à mesma vaga é 409", async () => {
    const vacancy = await createOpenVacancy();
    const { token } = await createLoggedStudent();

    await reportVacancy(token, vacancy.id).expect(201);
    const second = await reportVacancy(token, vacancy.id);

    expect(second.status).toBe(409);
    expect(second.body.message).toMatch(/já denunciou/i);
    expect(
      await ctx.dataSource
        .getRepository(Report)
        .count({ where: { vacancyId: vacancy.id } }),
    ).toBe(1);
  });

  it("responsável denuncia vaga de outro anunciante, mas não a do próprio", async () => {
    const other = await createAdvertiser(ctx.dataSource, ctx.hasher, {
      document: "11444777000161",
      email: `outro_resp_${Date.now()}@test.local`,
    });
    const ownVacancy = await createOpenVacancy();
    const otherVacancy = await createVacancy(
      ctx.dataSource,
      other.advertiser.id,
      other.responsible.id,
      {
        situation: VacancySituation.OPEN,
        publishedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * DAY_MS),
        slug: `vaga-outro-anunciante-${Date.now()}`,
        free: true,
        value: 0,
      },
    );

    const own = await reportVacancy(responsibleJwt, ownVacancy.id);
    expect(own.status).toBe(403);
    expect(own.body.message).toMatch(/próprio anunciante|seu anunciante/i);

    const valid = await reportVacancy(responsibleJwt, otherVacancy.id);
    expect(valid.status).toBe(201);
    expect(valid.body.data.situation).toBe(ReportSituation.OPEN);
  });

  it("exige autenticação e não aceita administrador", async () => {
    const vacancy = await createOpenVacancy();

    await ctx.request
      .post(REPORTS)
      .send({ vacancyId: vacancy.id, reason: ReportReason.OTHER })
      .expect(401);

    const admin = await reportVacancy(adminJwt, vacancy.id);
    expect(admin.status).toBe(403);
    expect(
      await ctx.dataSource.getRepository(Report).count(),
    ).toBe(0);
  });

  it("vaga inexistente é 404 e corpo inválido/estrito é 400", async () => {
    const { token } = await createLoggedStudent();
    const vacancy = await createOpenVacancy();

    await reportVacancy(
      token,
      "00000000-0000-4000-8000-000000000000",
    ).expect(404);

    await reportVacancy(token, "nao-e-uuid").expect(400);
    await reportVacancy(token, vacancy.id, { reason: "inventado" }).expect(400);
    await reportVacancy(token, vacancy.id, { situation: "procedente" }).expect(
      400,
    );
  });

  it.each([
    ["rascunho", VacancySituation.DRAFT],
    ["aguardando pagamento", VacancySituation.AWAITING_PAYMENT],
    ["encerrada", VacancySituation.CLOSED],
  ])(
    "vaga em %s não é denunciável: 404 e nada gravado",
    async (_label, situation) => {
      const { token } = await createLoggedStudent();
      const vacancy = await createOpenVacancy({ situation });

      await reportVacancy(token, vacancy.id).expect(404);

      expect(
        await ctx.dataSource
          .getRepository(Report)
          .count({ where: { vacancyId: vacancy.id } }),
      ).toBe(0);
    },
  );

  it("denúncia não altera a vaga com menos de 3 usuários diferentes", async () => {
    const vacancy = await createOpenVacancy();

    await reportByNewStudent(vacancy.id);
    await reportByNewStudent(vacancy.id);

    const stored = await ctx.dataSource
      .getRepository(Vacancy)
      .findOneByOrFail({ id: vacancy.id });
    expect(stored.situation).toBe(VacancySituation.OPEN);

    const search = await ctx.request.get(PUBLIC_VACANCIES).expect(200);
    expect(search.body.data.items).toHaveLength(1);
  });
});

describe("RN-V7 — terceira denúncia suspende e tira da busca", () => {
  it("3 denúncias de usuários diferentes suspendem a vaga e somem com busca e página", async () => {
    const vacancy = await createOpenVacancy();

    await reportByNewStudent(vacancy.id);
    await reportByNewStudent(vacancy.id);
    await reportByNewStudent(vacancy.id);

    const stored = await ctx.dataSource
      .getRepository(Vacancy)
      .findOneByOrFail({ id: vacancy.id });
    expect(stored.situation).toBe(VacancySituation.SUSPENDED);

    const search = await ctx.request.get(PUBLIC_VACANCIES).expect(200);
    expect(search.body.data.items).toHaveLength(0);

    await ctx.request
      .get(`${PUBLIC_VACANCIES}/${vacancy.slug}`)
      .expect(404);
  });

  it("3 denúncias simultâneas de usuários diferentes suspendem a vaga", async () => {
    const vacancy = await createOpenVacancy();
    const tokens: string[] = [];

    for (let i = 0; i < 3; i += 1) {
      tokens.push((await createLoggedStudent()).token);
    }

    const responses = await Promise.all(
      tokens.map((token) => reportVacancy(token, vacancy.id)),
    );

    expect(responses.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(
      await ctx.dataSource.getRepository(Report).count({
        where: { vacancyId: vacancy.id, situation: ReportSituation.OPEN },
      }),
    ).toBe(3);

    const stored = await ctx.dataSource
      .getRepository(Vacancy)
      .findOneByOrFail({ id: vacancy.id });
    expect(stored.situation).toBe(VacancySituation.SUSPENDED);
  });
});

describe("RN-V8 — fila e julgamento do administrador", () => {
  it("fila lista só denúncias abertas, com vaga e denunciante, e exige admin", async () => {
    const vacancy = await createOpenVacancy();
    const firstReporter = await createLoggedStudent();
    const first = await reportVacancy(
      firstReporter.token,
      vacancy.id,
    ).expect(201);
    await reportByNewStudent(vacancy.id);

    await ctx.request
      .get(ADMIN_REPORTS)
      .expect(401);
    await ctx.request
      .get(ADMIN_REPORTS)
      .set(authHeader(responsibleJwt))
      .expect(403);
    await ctx.request
      .get(ADMIN_REPORTS)
      .set(authHeader(firstReporter.token))
      .expect(403);

    const queue = await ctx.request
      .get(`${ADMIN_REPORTS}?page=1&limit=1`)
      .set(authHeader(adminJwt))
      .expect(200);

    expect(queue.body.data.total).toBe(2);
    expect(queue.body.data.items).toHaveLength(1);
    expect(queue.body.data.items[0]).toMatchObject({
      vacancyId: vacancy.id,
      situation: ReportSituation.OPEN,
      reporterRole: AccountRole.STUDENT,
      vacancy: {
        id: vacancy.id,
        advertiserId: advertiser.id,
        advertiserName: advertiser.displayName,
      },
    });
    expect(queue.body.data.items[0].reporterId).toBe(
      firstReporter.student.id,
    );
  });

  it("procedente encerra a vaga, resolve todas as denúncias, cancela candidaturas em andamento e pode desativar o anunciante", async () => {
    const vacancy = await createOpenVacancy();

    // Candidaturas antes das denúncias: a vaga ainda está aberta.
    const a = await createApplicant();
    const b = await createApplicant();
    const c = await createApplicant();

    const appA = await ctx.request
      .post(STUDENT_APPLICATIONS)
      .set(authHeader(a.token))
      .send({ vacancyId: vacancy.id })
      .expect(201);
    const appB = await ctx.request
      .post(STUDENT_APPLICATIONS)
      .set(authHeader(b.token))
      .send({ vacancyId: vacancy.id })
      .expect(201);
    const appC = await ctx.request
      .post(STUDENT_APPLICATIONS)
      .set(authHeader(c.token))
      .send({ vacancyId: vacancy.id })
      .expect(201);

    await ctx.request
      .patch(
        `${VACANCIES}/${vacancy.id}/applications/${appB.body.data.id}`,
      )
      .set(authHeader(responsibleJwt))
      .send({ situation: ApplicationSituation.INTERVIEW })
      .expect(200);

    await ctx.request
      .patch(
        `${VACANCIES}/${vacancy.id}/applications/${appC.body.data.id}`,
      )
      .set(authHeader(responsibleJwt))
      .send({ situation: ApplicationSituation.REJECTED })
      .expect(200);

    await suspendByThreeReports(vacancy);

    await ctx.request
      .post(`${ADMIN_REPORTS}/${vacancy.id}/judge`)
      .set(authHeader(responsibleJwt))
      .send({ decision: ReportDecision.UPHELD })
      .expect(403);
    await ctx.request
      .post(`${ADMIN_REPORTS}/${vacancy.id}/judge`)
      .send({ decision: ReportDecision.UPHELD })
      .expect(401);

    const res = await judge(vacancy.id, {
      decision: ReportDecision.UPHELD,
      deactivateAdvertiser: true,
    }).expect(200);

    expect(res.body.data).toMatchObject({
      vacancyId: vacancy.id,
      situation: VacancySituation.CLOSED,
      resolvedReports: 3,
      advertiserActive: false,
    });

    const closed = await ctx.dataSource
      .getRepository(Vacancy)
      .findOneByOrFail({ id: vacancy.id });
    expect(closed.situation).toBe(VacancySituation.CLOSED);
    expect(closed.closedAt).not.toBeNull();

    const reports = await ctx.dataSource
      .getRepository(Report)
      .find({ where: { vacancyId: vacancy.id } });
    expect(reports).toHaveLength(3);
    for (const report of reports) {
      expect(report.situation).toBe(ReportSituation.UPHELD);
      expect(report.resolvedBy).toBe(adminId);
      expect(report.resolvedAt).not.toBeNull();
    }

    const advertiserAfter = await ctx.dataSource
      .getRepository(Advertiser)
      .findOneByOrFail({ id: advertiser.id });
    expect(advertiserAfter.active).toBe(false);

    const appRepository = ctx.dataSource.getRepository(Application);
    const historyRepository =
      ctx.dataSource.getRepository(ApplicationHistory);

    const storedA = await appRepository.findOneByOrFail({
      id: appA.body.data.id,
    });
    const storedB = await appRepository.findOneByOrFail({
      id: appB.body.data.id,
    });
    const storedC = await appRepository.findOneByOrFail({
      id: appC.body.data.id,
    });
    expect(storedA.situation).toBe(ApplicationSituation.CANCELLED);
    expect(storedB.situation).toBe(ApplicationSituation.CANCELLED);
    expect(storedC.situation).toBe(ApplicationSituation.REJECTED);

    for (const id of [appA.body.data.id, appB.body.data.id]) {
      const history = await historyRepository.find({
        where: { applicationId: id },
        order: { changedAt: "ASC" },
      });
      const cancellation = history.find(
        (row) => row.newSituation === ApplicationSituation.CANCELLED,
      );
      expect(cancellation).toMatchObject({
        previousSituation:
          id === appB.body.data.id
            ? ApplicationSituation.INTERVIEW
            : ApplicationSituation.UNDER_REVIEW,
        newSituation: ApplicationSituation.CANCELLED,
        changedBy: null,
        changedByRole: null,
      });
    }

    const historyC = await historyRepository.find({
      where: { applicationId: appC.body.data.id },
    });
    expect(historyC).toHaveLength(1);
    expect(historyC[0].newSituation).toBe(ApplicationSituation.REJECTED);

    const queue = await ctx.request
      .get(ADMIN_REPORTS)
      .set(authHeader(adminJwt))
      .expect(200);
    expect(queue.body.data.total).toBe(0);

    // Julgar de novo não sobrescreve a primeira decisão.
    await judge(vacancy.id, { decision: ReportDecision.DISMISSED }).expect(
      409,
    );
  });

  it("procedente sem deactivateAdvertiser mantém o anunciante ativo", async () => {
    const vacancy = await createOpenVacancy();
    await suspendByThreeReports(vacancy);

    const res = await judge(vacancy.id, {
      decision: ReportDecision.UPHELD,
    }).expect(200);

    expect(res.body.data).toMatchObject({
      situation: VacancySituation.CLOSED,
      advertiserActive: true,
    });
    const advertiserAfter = await ctx.dataSource
      .getRepository(Advertiser)
      .findOneByOrFail({ id: advertiser.id });
    expect(advertiserAfter.active).toBe(true);
  });

  it("improcedente devolve a vaga suspensa para aberta e resolve as denúncias", async () => {
    const vacancy = await createOpenVacancy();
    await suspendByThreeReports(vacancy);

    const res = await judge(vacancy.id, {
      decision: ReportDecision.DISMISSED,
    }).expect(200);

    expect(res.body.data).toMatchObject({
      vacancyId: vacancy.id,
      situation: VacancySituation.OPEN,
      resolvedReports: 3,
    });

    const reopened = await ctx.dataSource
      .getRepository(Vacancy)
      .findOneByOrFail({ id: vacancy.id });
    expect(reopened.situation).toBe(VacancySituation.OPEN);

    const reports = await ctx.dataSource
      .getRepository(Report)
      .find({ where: { vacancyId: vacancy.id } });
    for (const report of reports) {
      expect(report.situation).toBe(ReportSituation.DISMISSED);
      expect(report.resolvedBy).toBe(adminId);
      expect(report.resolvedAt).not.toBeNull();
    }

    const search = await ctx.request.get(PUBLIC_VACANCIES).expect(200);
    expect(search.body.data.items).toHaveLength(1);
    await ctx.request
      .get(`${PUBLIC_VACANCIES}/${vacancy.slug}`)
      .expect(200);
  });

  it("improcedente em vaga que não estava suspensa mantém a situação", async () => {
    const vacancy = await createOpenVacancy();
    await reportByNewStudent(vacancy.id);

    const res = await judge(vacancy.id, {
      decision: ReportDecision.DISMISSED,
    }).expect(200);

    expect(res.body.data.situation).toBe(VacancySituation.OPEN);
  });

  it("improcedente em vaga suspensa com prazo vencido não a reabre", async () => {
    const vacancy = await createOpenVacancy({
      expiresAt: new Date(Date.now() - DAY_MS),
    });
    await suspendByThreeReports(vacancy);

    const res = await judge(vacancy.id, {
      decision: ReportDecision.DISMISSED,
    }).expect(200);

    expect(res.body.data.situation).toBe(VacancySituation.SUSPENDED);

    const stored = await ctx.dataSource
      .getRepository(Vacancy)
      .findOneByOrFail({ id: vacancy.id });
    expect(stored.situation).toBe(VacancySituation.SUSPENDED);

    // As denúncias foram resolvidas mesmo sem reabrir a vaga.
    const reports = await ctx.dataSource
      .getRepository(Report)
      .find({ where: { vacancyId: vacancy.id } });
    expect(
      reports.every(
        (report) => report.situation === ReportSituation.DISMISSED,
      ),
    ).toBe(true);
  });

  it("improcedente com deactivateAdvertiser é 400 e não altera nada", async () => {
    const vacancy = await createOpenVacancy();
    await suspendByThreeReports(vacancy);

    const res = await judge(vacancy.id, {
      decision: ReportDecision.DISMISSED,
      deactivateAdvertiser: true,
    });
    expect(res.status).toBe(400);

    const stored = await ctx.dataSource
      .getRepository(Vacancy)
      .findOneByOrFail({ id: vacancy.id });
    expect(stored.situation).toBe(VacancySituation.SUSPENDED);
    expect(
      await ctx.dataSource.getRepository(Report).count({ where: { vacancyId: vacancy.id, situation: ReportSituation.OPEN } }),
    ).toBe(3);
  });

  it("julgar vaga inexistente é 404, vaga sem denúncias abertas é 409 e id inválido é 400", async () => {
    const vacancy = await createOpenVacancy();

    await judge("00000000-0000-4000-8000-000000000000", {
      decision: ReportDecision.DISMISSED,
    }).expect(404);

    await judge(vacancy.id, { decision: ReportDecision.DISMISSED }).expect(
      409,
    );

    await judge("nao-e-uuid", { decision: ReportDecision.DISMISSED }).expect(
      400,
    );

    await judge(vacancy.id, {
      decision: "inventada",
    }).expect(400);
  });
});

describe("RF25 / RN-VG2 — encerrar a vaga cancela candidaturas em andamento", () => {
  it("candidaturas em análise e entrevista ficam canceladas com histórico do sistema", async () => {
    const vacancy = await createOpenVacancy();
    const a = await createApplicant();
    const b = await createApplicant();

    const appA = await ctx.request
      .post(STUDENT_APPLICATIONS)
      .set(authHeader(a.token))
      .send({ vacancyId: vacancy.id })
      .expect(201);
    const appB = await ctx.request
      .post(STUDENT_APPLICATIONS)
      .set(authHeader(b.token))
      .send({ vacancyId: vacancy.id })
      .expect(201);

    await ctx.request
      .patch(
        `${VACANCIES}/${vacancy.id}/applications/${appB.body.data.id}`,
      )
      .set(authHeader(responsibleJwt))
      .send({ situation: ApplicationSituation.INTERVIEW })
      .expect(200);

    await ctx.request
      .post(`${VACANCIES}/${vacancy.id}/close`)
      .set(authHeader(responsibleJwt))
      .expect(200);

    const applications = await ctx.dataSource
      .getRepository(Application)
      .find({ where: { vacancyId: vacancy.id } });
    expect(
      applications.every(
        (app) => app.situation === ApplicationSituation.CANCELLED,
      ),
    ).toBe(true);

    const history = await ctx.dataSource
      .getRepository(ApplicationHistory)
      .find({
        where: { applicationId: appA.body.data.id },
      });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      previousSituation: ApplicationSituation.UNDER_REVIEW,
      newSituation: ApplicationSituation.CANCELLED,
      changedBy: null,
      changedByRole: null,
    });

    const historyB = await ctx.dataSource
      .getRepository(ApplicationHistory)
      .find({
        where: { applicationId: appB.body.data.id },
      });
    const systemCancellation = historyB.find(
      (row) => row.newSituation === ApplicationSituation.CANCELLED,
    );
    expect(systemCancellation).toMatchObject({
      previousSituation: ApplicationSituation.INTERVIEW,
      changedBy: null,
      changedByRole: null,
    });
  });
});
