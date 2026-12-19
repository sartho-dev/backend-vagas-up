// POR QUE EXISTE: a RN-VG2 promete que nenhuma vaga fica no ar além de 60
// dias e que o anunciante é avisado antes; a RN-VG7, que anunciante
// desativado não deixa vaga aberta. A rotina roda sem ninguém olhando, então
// precisa ser idempotente: rodar duas vezes não pode encerrar duas vezes nem
// repetir aviso.
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { createTestContext, TestContext, loginAs, authHeader } from "../../utils/app";
import { truncateAll } from "../../setup/truncate";
import {
  createAdmin,
  createAdvertiser,
  createStudent,
  createVacancy,
  DEFAULT_PASSWORD,
} from "../../utils/fixtures";
import { VerificationStatus } from "@/modules/advertiser/types/AdvertiserEnums";
import { Advertiser } from "@/modules/advertiser/schema/Advertiser.schema";
import { Responsible } from "@/modules/advertiser/schema/Responsible.schema";
import {
  VacancyModality,
  VacancySituation,
} from "@/modules/vacancy/types/VacancyEnums";
import { Vacancy } from "@/modules/vacancy/schema/Vacancy.schema";
import { Application } from "@/modules/application/schema/Application.schema";
import { ApplicationHistory } from "@/modules/application/schema/ApplicationHistory.schema";
import { ApplicationSituation } from "@/modules/application/types/ApplicationEnums";
import { EducationLevel } from "@/modules/student/types/StudentEnums";
import { Notification } from "@/modules/notification/schema/Notification.schema";
import { NotificationType } from "@/modules/notification/types/NotificationEnums";
import { AccountRole } from "@/modules/auth/types/AccountRole";
import { ReportReason } from "@/modules/report/types/ReportEnums";
import { Student } from "@/modules/student/schema/Student.schema";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

let ctx: TestContext;
let advertiser: Advertiser;
let responsible: Responsible;
let seq = 0;

function nextSeq(): number {
  seq += 1;
  return seq;
}

async function createLiveVacancy(
  expiresAt: Date,
  overrides: Partial<Vacancy> = {},
  advertiserId = advertiser.id,
  responsibleId = responsible.id,
): Promise<Vacancy> {
  return await createVacancy(ctx.dataSource, advertiserId, responsibleId, {
    situation: VacancySituation.OPEN,
    publishedAt: new Date(expiresAt.getTime() - 60 * DAY_MS),
    expiresAt,
    slug: `vaga-rotina-${Date.now()}-${nextSeq()}`,
    title: "Auxiliar administrativo",
    description: "Vaga de auxiliar administrativo no centro, 30 h semanais.",
    modality: VacancyModality.ON_SITE,
    city: "Campo Grande",
    workHours: 30,
    minEducation: EducationLevel.HIGH_SCHOOL_COMPLETE,
    free: true,
    value: 0,
    ...overrides,
  });
}

async function createCandidate(): Promise<Student> {
  const n = nextSeq();
  return await createStudent(ctx.dataSource, ctx.hasher, {
    cpf: String(39053344705 + n),
    email: `rotina_${Date.now()}_${n}@test.local`,
  });
}

async function addApplication(
  vacancyId: string,
  situation: ApplicationSituation,
): Promise<{ application: Application; student: Student }> {
  const student = await createCandidate();
  const repository = ctx.dataSource.getRepository(Application);
  const application = await repository.save(
    repository.create({ vacancyId, studentId: student.id, situation }),
  );
  return { application, student };
}

async function reload(id: string): Promise<Vacancy> {
  return await ctx.dataSource.getRepository(Vacancy).findOneByOrFail({ id });
}

async function notificationsOf(accountId: string, role: AccountRole) {
  return await ctx.dataSource.getRepository(Notification).find({
    where: { accountId, accountRole: role },
  });
}

function run(now: Date) {
  return ctx.container.vacancyMaintenanceService.runDaily(now);
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
  ctx.emailSender.reset();
  const created = await createAdvertiser(ctx.dataSource, ctx.hasher, {
    verification: VerificationStatus.VERIFIED,
    email: `resp_rotina_${Date.now()}@test.local`,
  });
  advertiser = created.advertiser;
  responsible = created.responsible;
});

describe("RN-VG2 — encerramento automático aos 60 dias", () => {
  it("vaga publicada há 60 dias e 1 min é encerrada e cancela as candidaturas em andamento", async () => {
    const now = new Date();
    const vacancy = await createLiveVacancy(new Date(now.getTime() - MINUTE_MS));
    const underReview = await addApplication(vacancy.id, ApplicationSituation.UNDER_REVIEW);
    const interview = await addApplication(vacancy.id, ApplicationSituation.INTERVIEW);
    const rejected = await addApplication(vacancy.id, ApplicationSituation.REJECTED);

    const report = await run(now);

    expect(report.expiredClosed).toBe(1);
    const closed = await reload(vacancy.id);
    expect(closed.situation).toBe(VacancySituation.CLOSED);
    expect(closed.closedAt).not.toBeNull();

    const applications = ctx.dataSource.getRepository(Application);
    for (const { application, student } of [underReview, interview]) {
      const saved = await applications.findOneByOrFail({ id: application.id });
      expect(saved.situation).toBe(ApplicationSituation.CANCELLED);

      const history = await ctx.dataSource
        .getRepository(ApplicationHistory)
        .findBy({ applicationId: application.id });
      expect(history).toHaveLength(1);
      expect(history[0].newSituation).toBe(ApplicationSituation.CANCELLED);
      expect(history[0].changedBy).toBeNull();
      expect(history[0].changedByRole).toBeNull();

      const notifications = await notificationsOf(student.id, AccountRole.STUDENT);
      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe(NotificationType.APPLICATION_STATUS);
    }

    // Final não muda nem é avisada.
    const untouched = await applications.findOneByOrFail({ id: rejected.application.id });
    expect(untouched.situation).toBe(ApplicationSituation.REJECTED);
    expect(await notificationsOf(rejected.student.id, AccountRole.STUDENT)).toHaveLength(0);

    expect(ctx.emailSender.sent.map((email) => email.to).sort()).toEqual(
      [underReview.student.email, interview.student.email].sort(),
    );
  });

  it("rodar duas vezes não encerra de novo nem duplica histórico, aviso ou e-mail", async () => {
    const now = new Date();
    const vacancy = await createLiveVacancy(new Date(now.getTime() - MINUTE_MS));
    const { application, student } = await addApplication(
      vacancy.id,
      ApplicationSituation.UNDER_REVIEW,
    );

    await run(now);
    const second = await run(new Date(now.getTime() + MINUTE_MS));

    expect(second.expiredClosed).toBe(0);
    expect(
      await ctx.dataSource
        .getRepository(ApplicationHistory)
        .countBy({ applicationId: application.id }),
    ).toBe(1);
    expect(await notificationsOf(student.id, AccountRole.STUDENT)).toHaveLength(1);
    expect(ctx.emailSender.sent).toHaveLength(1);
  });

  it("vaga que vence daqui a 1 min continua aberta", async () => {
    const now = new Date();
    const vacancy = await createLiveVacancy(new Date(now.getTime() + MINUTE_MS));

    await run(now);

    expect((await reload(vacancy.id)).situation).toBe(VacancySituation.OPEN);
  });

  it("vaga suspensa por denúncia também vence", async () => {
    const now = new Date();
    const vacancy = await createLiveVacancy(new Date(now.getTime() - MINUTE_MS), {
      situation: VacancySituation.SUSPENDED,
    });

    await run(now);

    expect((await reload(vacancy.id)).situation).toBe(VacancySituation.CLOSED);
  });
});

describe("RN-VG2 — avisos de 7 dias e 1 dia antes", () => {
  it("avisa os responsáveis ativos uma única vez em cada marco", async () => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 6 * DAY_MS);
    const vacancy = await createLiveVacancy(expiresAt);
    const inactive = await ctx.dataSource.getRepository(Responsible).save(
      ctx.dataSource.getRepository(Responsible).create({
        advertiserId: advertiser.id,
        name: "Ex-responsável",
        email: `resp_inativo_${Date.now()}@test.local`,
        passwordHash: await ctx.hasher.hash(DEFAULT_PASSWORD),
        active: false,
      }),
    );

    const first = await run(now);
    const again = await run(new Date(now.getTime() + MINUTE_MS));

    expect(first.warned7d).toBe(1);
    expect(again.warned7d).toBe(0);
    let notifications = await notificationsOf(responsible.id, AccountRole.RESPONSIBLE);
    expect(notifications).toHaveLength(1);
    expect(notifications[0].type).toBe(NotificationType.VACANCY_EXPIRING);
    expect(notifications[0].text).toContain("em 7 dias");
    expect(await notificationsOf(inactive.id, AccountRole.RESPONSIBLE)).toHaveLength(0);
    expect(ctx.emailSender.sent.map((email) => email.to)).toEqual([responsible.email]);

    // Véspera: chega o aviso de 1 dia, também uma vez só.
    const eve = new Date(expiresAt.getTime() - 12 * 60 * MINUTE_MS);
    expect((await run(eve)).warned1d).toBe(1);
    expect((await run(new Date(eve.getTime() + MINUTE_MS))).warned1d).toBe(0);

    notifications = await notificationsOf(responsible.id, AccountRole.RESPONSIBLE);
    expect(notifications).toHaveLength(2);
    expect(notifications.map((n) => n.text).some((text) => text.includes("amanhã"))).toBe(true);

    const saved = await reload(vacancy.id);
    expect(saved.expiryWarned7dAt).not.toBeNull();
    expect(saved.expiryWarned1dAt).not.toBeNull();
  });

  it("se a rotina só roda na véspera, manda o aviso de 1 dia e não o de 7", async () => {
    const now = new Date();
    await createLiveVacancy(new Date(now.getTime() + 12 * 60 * MINUTE_MS));

    const report = await run(now);

    expect(report.warned7d).toBe(0);
    expect(report.warned1d).toBe(1);
    expect(await notificationsOf(responsible.id, AccountRole.RESPONSIBLE)).toHaveLength(1);
  });

  it("vaga longe do vencimento ou suspensa não recebe aviso", async () => {
    const now = new Date();
    await createLiveVacancy(new Date(now.getTime() + 20 * DAY_MS));
    await createLiveVacancy(new Date(now.getTime() + 3 * DAY_MS), {
      situation: VacancySituation.SUSPENDED,
    });

    const report = await run(now);

    expect(report.warned7d + report.warned1d).toBe(0);
    expect(await notificationsOf(responsible.id, AccountRole.RESPONSIBLE)).toHaveLength(0);
  });
});

describe("RN-VG7 — anunciante desativado", () => {
  it("a rotina encerra as vagas no ar de anunciante inativo e cancela as candidaturas", async () => {
    const now = new Date();
    const vacancy = await createLiveVacancy(new Date(now.getTime() + 30 * DAY_MS));
    const { application } = await addApplication(vacancy.id, ApplicationSituation.INTERVIEW);
    await ctx.dataSource
      .getRepository(Advertiser)
      .update({ id: advertiser.id }, { active: false });

    const report = await run(now);

    expect(report.inactiveAdvertiserClosed).toBe(1);
    expect((await reload(vacancy.id)).situation).toBe(VacancySituation.CLOSED);
    const saved = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: application.id });
    expect(saved.situation).toBe(ApplicationSituation.CANCELLED);
  });

  it("denúncia procedente que desativa o anunciante encerra na hora as outras vagas dele", async () => {
    const admin = await createAdmin(ctx.dataSource, ctx.hasher);
    const adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
    const now = new Date();
    const reported = await createLiveVacancy(new Date(now.getTime() + 30 * DAY_MS));
    const other = await createLiveVacancy(new Date(now.getTime() + 40 * DAY_MS));
    const { application, student } = await addApplication(
      other.id,
      ApplicationSituation.UNDER_REVIEW,
    );

    const reporter = await createCandidate();
    const reporterJwt = (await loginAs(ctx, reporter.email, DEFAULT_PASSWORD)).token;
    await ctx.request
      .post("/api/v1/reports")
      .set(authHeader(reporterJwt))
      .send({ vacancyId: reported.id, reason: ReportReason.MONEY })
      .expect(201);

    await ctx.request
      .post(`/api/v1/admin/reports/${reported.id}/judge`)
      .set(authHeader(adminJwt))
      .send({ decision: "procedente", deactivateAdvertiser: true })
      .expect(200);

    expect((await reload(other.id)).situation).toBe(VacancySituation.CLOSED);
    const saved = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: application.id });
    expect(saved.situation).toBe(ApplicationSituation.CANCELLED);
    expect(await notificationsOf(student.id, AccountRole.STUDENT)).toHaveLength(1);
  });
});
