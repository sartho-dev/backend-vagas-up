// POR QUE EXISTE: a RF35 promete que o usuário fica sabendo de cinco eventos
// pelo sino e por e-mail. A notificação nasce na MESMA transação da ação (se
// a ação falha, não sobra aviso de algo que não aconteceu) e o e-mail sai
// depois do commit (se o SMTP falha, a ação e o sino continuam valendo).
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
import { Advertiser } from "@/modules/advertiser/schema/Advertiser.schema";
import { Responsible } from "@/modules/advertiser/schema/Responsible.schema";
import {
  VacancyModality,
  VacancySituation,
} from "@/modules/vacancy/types/VacancyEnums";
import { Vacancy } from "@/modules/vacancy/schema/Vacancy.schema";
import { Application } from "@/modules/application/schema/Application.schema";
import { ApplicationSituation } from "@/modules/application/types/ApplicationEnums";
import { EducationLevel, ProfileVisibility } from "@/modules/student/types/StudentEnums";
import { Formation } from "@/modules/formation/schema/Formation.schema";
import { FormationStatus } from "@/modules/formation/types/FormationEnums";
import { Notification } from "@/modules/notification/schema/Notification.schema";
import { NotificationType } from "@/modules/notification/types/NotificationEnums";
import { AccountRole } from "@/modules/auth/types/AccountRole";
import { ReportReason } from "@/modules/report/types/ReportEnums";

const NOTIFICATIONS = "/api/v1/notifications";
const APPLICATIONS = "/api/v1/students/me/applications";
const VACANCIES = "/api/v1/vacancies";
const DAY_MS = 24 * 60 * 60 * 1000;

let ctx: TestContext;
let advertiser: Advertiser;
let responsible: Responsible;
let responsibleJwt: string;
let seq = 0;

function nextSeq(): number {
  seq += 1;
  return seq;
}

async function createLoggedStudent(overrides: { visibility?: ProfileVisibility } = {}) {
  const n = nextSeq();
  const student = await createStudent(ctx.dataSource, ctx.hasher, {
    cpf: String(39053344705 + n),
    email: `notif_student_${Date.now()}_${n}@test.local`,
    name: `Candidata Teste ${n}`,
    educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    birthDate: "2000-01-01",
    ...overrides,
  });
  await ctx.dataSource.getRepository(Formation).save(
    ctx.dataSource.getRepository(Formation).create({
      studentId: student.id,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      courseId: null,
      institution: "UFMS",
      status: FormationStatus.IN_PROGRESS,
      startDate: "2024-02-01",
      endDate: null,
    }),
  );
  const auth = await loginAs(ctx, student.email, DEFAULT_PASSWORD);
  return { student, token: auth.token };
}

async function addResponsible(active: boolean): Promise<Responsible> {
  const repository = ctx.dataSource.getRepository(Responsible);
  return await repository.save(
    repository.create({
      advertiserId: advertiser.id,
      name: "Outra Responsável",
      email: `resp_extra_${Date.now()}_${nextSeq()}@test.local`,
      passwordHash: await ctx.hasher.hash(DEFAULT_PASSWORD),
      active,
    }),
  );
}

async function createOpenVacancy(): Promise<Vacancy> {
  return await createVacancy(ctx.dataSource, advertiser.id, responsible.id, {
    situation: VacancySituation.OPEN,
    publishedAt: new Date(),
    expiresAt: new Date(Date.now() + 30 * DAY_MS),
    slug: `vaga-notif-${Date.now()}-${nextSeq()}`,
    title: "Estágio em atendimento",
    description: "Vaga de estágio para atendimento ao cliente, das 13h às 19h.",
    modality: VacancyModality.ON_SITE,
    city: "Campo Grande",
    workHours: 30,
    minEducation: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
    free: true,
    value: 0,
  });
}

async function apply(token: string, vacancyId: string): Promise<string> {
  const res = await ctx.request
    .post(APPLICATIONS)
    .set(authHeader(token))
    .send({ vacancyId })
    .expect(201);
  return res.body.data.id;
}

function changeSituation(
  vacancyId: string,
  applicationId: string,
  situation: ApplicationSituation,
) {
  return ctx.request
    .patch(`${VACANCIES}/${vacancyId}/applications/${applicationId}`)
    .set(authHeader(responsibleJwt))
    .send({ situation });
}

async function notificationsOf(
  accountId: string,
  accountRole: AccountRole,
): Promise<Notification[]> {
  return await ctx.dataSource.getRepository(Notification).find({
    where: { accountId, accountRole },
    order: { createdAt: "ASC", id: "ASC" },
  });
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
  ctx.emailSender.reset();

  const created = await createAdvertiser(ctx.dataSource, ctx.hasher, {
    verification: VerificationStatus.VERIFIED,
    displayName: "Padaria Notificada",
    email: `resp_notif_${Date.now()}@test.local`,
  });
  advertiser = created.advertiser;
  responsible = created.responsible;
  responsibleJwt = (
    await loginAs(ctx, responsible.email, DEFAULT_PASSWORD)
  ).token;
});

describe("RF35 — os cinco eventos geram notificação e e-mail", () => {
  it("nova candidatura avisa os responsáveis ATIVOS do anunciante", async () => {
    const other = await addResponsible(true);
    const inactive = await addResponsible(false);
    const vacancy = await createOpenVacancy();
    const { token } = await createLoggedStudent();

    await apply(token, vacancy.id);

    for (const target of [responsible, other]) {
      const [notification] = await notificationsOf(
        target.id,
        AccountRole.RESPONSIBLE,
      );
      expect(notification.type).toBe(NotificationType.NEW_APPLICATION);
      expect(notification.text).toContain("Estágio em atendimento");
      expect(notification.readAt).toBeNull();
    }
    expect(await notificationsOf(inactive.id, AccountRole.RESPONSIBLE)).toHaveLength(0);

    const recipients = ctx.emailSender.sent.map((email) => email.to).sort();
    expect(recipients).toEqual([other.email, responsible.email].sort());
  });

  it("mudança de situação pelo anunciante avisa o candidato; cancelamento próprio não", async () => {
    const vacancy = await createOpenVacancy();
    const { student, token } = await createLoggedStudent();
    const applicationId = await apply(token, vacancy.id);
    ctx.emailSender.reset();

    await changeSituation(vacancy.id, applicationId, ApplicationSituation.INTERVIEW).expect(200);

    const [notification] = await notificationsOf(student.id, AccountRole.STUDENT);
    expect(notification.type).toBe(NotificationType.APPLICATION_STATUS);
    expect(notification.text).toContain("Entrevista");
    expect(notification.link).toBe(`/candidaturas/${applicationId}`);
    expect(ctx.emailSender.sent.map((email) => email.to)).toEqual([student.email]);

    await ctx.request
      .post(`${APPLICATIONS}/${applicationId}/cancel`)
      .set(authHeader(token))
      .expect(200);

    expect(await notificationsOf(student.id, AccountRole.STUDENT)).toHaveLength(1);
  });

  it("encerrar a vaga avisa os candidatos com candidatura em andamento", async () => {
    const vacancy = await createOpenVacancy();
    const { student, token } = await createLoggedStudent();
    await apply(token, vacancy.id);
    ctx.emailSender.reset();

    await ctx.request
      .post(`${VACANCIES}/${vacancy.id}/close`)
      .set(authHeader(responsibleJwt))
      .expect(200);

    const [notification] = await notificationsOf(student.id, AccountRole.STUDENT);
    expect(notification.type).toBe(NotificationType.APPLICATION_STATUS);
    expect(notification.text).toContain("foi encerrada");
    expect(ctx.emailSender.sent.map((email) => email.to)).toEqual([student.email]);
  });

  it("contato do anunciante avisa o candidato", async () => {
    const { student } = await createLoggedStudent({
      visibility: ProfileVisibility.VERIFIED_ONLY,
    });

    await ctx.request
      .post(`/api/v1/talent/${student.id}/contacts`)
      .set(authHeader(responsibleJwt))
      .send({ message: "Gostamos do seu perfil." })
      .expect(201);

    const [notification] = await notificationsOf(student.id, AccountRole.STUDENT);
    expect(notification.type).toBe(NotificationType.ADVERTISER_CONTACT);
    expect(notification.text).toContain("Padaria Notificada");
    expect(notification.text).toContain("Gostamos do seu perfil.");
    expect(ctx.emailSender.sent.map((email) => email.to)).toEqual([student.email]);
  });

  it("resultado da verificação avisa os responsáveis do anunciante", async () => {
    const admin = await createAdmin(ctx.dataSource, ctx.hasher);
    const adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
    const pending = await createAdvertiser(ctx.dataSource, ctx.hasher, {
      document: "11444777000161",
      displayName: "Loja Pendente",
      email: `resp_pending_${Date.now()}@test.local`,
      verificationRequestedAt: new Date(),
    });

    await ctx.request
      .patch(`/api/v1/admin/advertisers/${pending.advertiser.id}/verification`)
      .set(authHeader(adminJwt))
      .send({ decision: "reject", reason: "Documento ilegível" })
      .expect(204);

    const [notification] = await notificationsOf(
      pending.responsible.id,
      AccountRole.RESPONSIBLE,
    );
    expect(notification.type).toBe(NotificationType.VERIFICATION_RESULT);
    expect(notification.text).toContain("recusada");
    expect(notification.text).toContain("Documento ilegível");
    expect(ctx.emailSender.sent.map((email) => email.to)).toEqual([
      pending.responsible.email,
    ]);
  });

  it("resultado da denúncia avisa denunciantes e, se procedente, o anunciante sem identificar quem denunciou", async () => {
    const admin = await createAdmin(ctx.dataSource, ctx.hasher);
    const adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
    const vacancy = await createOpenVacancy();
    const reporters = [];
    for (let i = 0; i < 2; i += 1) {
      const reporter = await createLoggedStudent();
      await ctx.request
        .post("/api/v1/reports")
        .set(authHeader(reporter.token))
        .send({ vacancyId: vacancy.id, reason: ReportReason.FAKE })
        .expect(201);
      reporters.push(reporter.student);
    }
    ctx.emailSender.reset();

    await ctx.request
      .post(`/api/v1/admin/reports/${vacancy.id}/judge`)
      .set(authHeader(adminJwt))
      .send({ decision: "procedente" })
      .expect(200);

    for (const reporter of reporters) {
      const [notification] = await notificationsOf(reporter.id, AccountRole.STUDENT);
      expect(notification.type).toBe(NotificationType.REPORT_RESULT);
      expect(notification.text).toContain("procedente");
    }

    const [forAdvertiser] = await notificationsOf(responsible.id, AccountRole.RESPONSIBLE);
    expect(forAdvertiser.type).toBe(NotificationType.REPORT_RESULT);
    for (const reporter of reporters) {
      expect(forAdvertiser.text).not.toContain(reporter.name);
      expect(forAdvertiser.text).not.toContain(reporter.email);
    }

    const recipients = ctx.emailSender.sent.map((email) => email.to).sort();
    expect(recipients).toEqual(
      [...reporters.map((reporter) => reporter.email), responsible.email].sort(),
    );
  });
});

describe("RF35 — transação e e-mail", () => {
  it("falha no envio do e-mail não desfaz a mudança de situação nem a notificação", async () => {
    const vacancy = await createOpenVacancy();
    const { student, token } = await createLoggedStudent();
    const applicationId = await apply(token, vacancy.id);
    ctx.emailSender.reset();
    ctx.emailSender.failNext = true;

    await changeSituation(vacancy.id, applicationId, ApplicationSituation.INTERVIEW).expect(200);

    const application = await ctx.dataSource
      .getRepository(Application)
      .findOneByOrFail({ id: applicationId });
    expect(application.situation).toBe(ApplicationSituation.INTERVIEW);
    expect(await notificationsOf(student.id, AccountRole.STUDENT)).toHaveLength(1);
    expect(ctx.emailSender.sent).toHaveLength(0);
  });

  it("o e-mail só sai depois que a notificação está gravada", async () => {
    const vacancy = await createOpenVacancy();
    const { student, token } = await createLoggedStudent();
    const applicationId = await apply(token, vacancy.id);
    let persistedWhenSent = -1;
    ctx.emailSender.onSend = async () => {
      // Outra conexão: só enxerga o que já foi commitado.
      persistedWhenSent = (await notificationsOf(student.id, AccountRole.STUDENT)).length;
    };

    await changeSituation(vacancy.id, applicationId, ApplicationSituation.INTERVIEW).expect(200);

    expect(persistedWhenSent).toBe(1);
  });

  it("ação recusada não deixa notificação", async () => {
    const vacancy = await createOpenVacancy();
    const { student, token } = await createLoggedStudent();
    const applicationId = await apply(token, vacancy.id);

    // em_analise → aprovada pula a entrevista: 409 (RN-C6).
    await changeSituation(vacancy.id, applicationId, ApplicationSituation.APPROVED).expect(409);

    expect(await notificationsOf(student.id, AccountRole.STUDENT)).toHaveLength(0);
  });
});

describe("RF35 — rotas do sino", () => {
  async function seedNotifications(accountId: string, role: AccountRole, count: number) {
    const repository = ctx.dataSource.getRepository(Notification);
    const base = Date.now();
    const saved: Notification[] = [];
    for (let i = 0; i < count; i += 1) {
      saved.push(
        await repository.save(
          repository.create({
            accountId,
            accountRole: role,
            type: NotificationType.APPLICATION_STATUS,
            text: `Aviso ${i}`,
            link: null,
            readAt: null,
            createdAt: new Date(base + i * 1000),
          }),
        ),
      );
    }
    return saved;
  }

  it("lista só as próprias, mais recentes primeiro, com contagem de não lidas", async () => {
    const { student, token } = await createLoggedStudent();
    const { student: other } = await createLoggedStudent();
    await seedNotifications(student.id, AccountRole.STUDENT, 3);
    await seedNotifications(other.id, AccountRole.STUDENT, 2);

    const res = await ctx.request
      .get(NOTIFICATIONS)
      .set(authHeader(token))
      .expect(200);

    expect(res.body.data.total).toBe(3);
    expect(res.body.data.unreadCount).toBe(3);
    expect(res.body.data.items.map((n: { text: string }) => n.text)).toEqual([
      "Aviso 2",
      "Aviso 1",
      "Aviso 0",
    ]);
    expect(res.body.data.items[0]).not.toHaveProperty("accountId");
  });

  it("marca como lida (idempotente) e filtra as não lidas", async () => {
    const { student, token } = await createLoggedStudent();
    const [first] = await seedNotifications(student.id, AccountRole.STUDENT, 2);

    const read = await ctx.request
      .patch(`${NOTIFICATIONS}/${first.id}/read`)
      .set(authHeader(token))
      .expect(200);
    expect(read.body.data.readAt).not.toBeNull();

    const again = await ctx.request
      .patch(`${NOTIFICATIONS}/${first.id}/read`)
      .set(authHeader(token))
      .expect(200);
    expect(again.body.data.readAt).toBe(read.body.data.readAt);

    const unread = await ctx.request
      .get(`${NOTIFICATIONS}?unreadOnly=true`)
      .set(authHeader(token))
      .expect(200);
    expect(unread.body.data.total).toBe(1);
    expect(unread.body.data.unreadCount).toBe(1);
    expect(unread.body.data.items[0].text).toBe("Aviso 1");
  });

  it("notificação de outro usuário responde 403 e não é marcada", async () => {
    const { token } = await createLoggedStudent();
    const { student: other } = await createLoggedStudent();
    const [foreign] = await seedNotifications(other.id, AccountRole.STUDENT, 1);

    await ctx.request
      .patch(`${NOTIFICATIONS}/${foreign.id}/read`)
      .set(authHeader(token))
      .expect(403);

    // Mesmo id, papel diferente: o responsável também não alcança.
    await ctx.request
      .patch(`${NOTIFICATIONS}/${foreign.id}/read`)
      .set(authHeader(responsibleJwt))
      .expect(403);

    const reloaded = await ctx.dataSource
      .getRepository(Notification)
      .findOneByOrFail({ id: foreign.id });
    expect(reloaded.readAt).toBeNull();
  });

  it("id malformado 400, inexistente 404 e filtro inválido 400", async () => {
    const { token } = await createLoggedStudent();

    await ctx.request
      .patch(`${NOTIFICATIONS}/nao-e-uuid/read`)
      .set(authHeader(token))
      .expect(400);
    await ctx.request
      .patch(`${NOTIFICATIONS}/00000000-0000-4000-8000-000000000000/read`)
      .set(authHeader(token))
      .expect(404);
    await ctx.request
      .get(`${NOTIFICATIONS}?unreadOnly=talvez`)
      .set(authHeader(token))
      .expect(400);
    await ctx.request
      .get(`${NOTIFICATIONS}?foo=1`)
      .set(authHeader(token))
      .expect(400);
  });

  it("401 sem token, 403 para admin e 200 para candidato e responsável", async () => {
    const admin = await createAdmin(ctx.dataSource, ctx.hasher);
    const adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
    const { token } = await createLoggedStudent();

    await ctx.request.get(NOTIFICATIONS).expect(401);
    await ctx.request.get(NOTIFICATIONS).set(authHeader(adminJwt)).expect(403);
    await ctx.request.get(NOTIFICATIONS).set(authHeader(token)).expect(200);
    await ctx.request.get(NOTIFICATIONS).set(authHeader(responsibleJwt)).expect(200);
  });
});
