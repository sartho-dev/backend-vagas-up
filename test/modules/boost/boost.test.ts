// POR QUE EXISTE: acelerar a vaga é o único pagamento do site. O que não pode
// falhar: o preço ser dias × preço por dia, o destaque só valer depois do PIX
// pago, o mesmo pagamento nunca somar dias duas vezes, o webhook recusar
// quem não prova ser o Abacate Pay, e o destaque não passar do fim da vaga.
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import {
  createTestContext,
  TestContext,
  loginAs,
  authHeader,
  TEST_WEBHOOK_SECRET,
} from "../../utils/app";
import { truncateAll } from "../../setup/truncate";
import {
  createAdmin,
  createAdvertiser,
  createVacancy,
  DEFAULT_PASSWORD,
} from "../../utils/fixtures";
import { VerificationStatus } from "@/modules/advertiser/types/AdvertiserEnums";
import { Advertiser } from "@/modules/advertiser/schema/Advertiser.schema";
import { Responsible } from "@/modules/advertiser/schema/Responsible.schema";
import { Vacancy } from "@/modules/vacancy/schema/Vacancy.schema";
import { VacancyModality, VacancySituation } from "@/modules/vacancy/types/VacancyEnums";
import { EducationLevel } from "@/modules/student/types/StudentEnums";
import { VacancyBoost } from "@/modules/boost/schema/VacancyBoost.schema";
import { BoostSituation } from "@/modules/boost/types/BoostEnums";
import { Notification } from "@/modules/notification/schema/Notification.schema";
import { NotificationType } from "@/modules/notification/types/NotificationEnums";
import { abacatePaySignature } from "@/modules/boost/gateway/abacatePayWebhook";
import { SettingKey } from "@/modules/pricing/types/PricingEnums";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEBHOOK = "/api/v1/webhooks/abacatepay";

let ctx: TestContext;
let advertiser: Advertiser;
let responsible: Responsible;
let jwt: string;
let seq = 0;

async function openVacancy(overrides: Partial<Vacancy> = {}): Promise<Vacancy> {
  seq += 1;
  return await createVacancy(ctx.dataSource, advertiser.id, responsible.id, {
    situation: VacancySituation.OPEN,
    publishedAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * DAY_MS),
    slug: `vaga-destaque-${Date.now()}-${seq}`,
    title: `Vaga para acelerar ${seq}`,
    description: "Vaga de teste para o destaque pago, das 8h às 14h.",
    modality: VacancyModality.ON_SITE,
    city: "Campo Grande",
    workHours: 30,
    minEducation: EducationLevel.HIGH_SCHOOL_COMPLETE,
    free: true,
    value: 0,
    ...overrides,
  });
}

function requestBoost(vacancyId: string, days: number, token = jwt) {
  return ctx.request
    .post(`/api/v1/vacancies/${vacancyId}/boost`)
    .set(authHeader(token))
    .send({ days });
}

function paidEvent(chargeId: string, eventId = `log_${chargeId}`) {
  return {
    id: eventId,
    event: "transparent.completed",
    apiVersion: 2,
    devMode: true,
    data: {
      transparent: { id: chargeId, status: "PAID", amount: 100, metadata: {} },
      customer: null,
      payerInformation: { method: "PIX" },
    },
  };
}

// O corpo vai como texto exato: a assinatura é sobre os bytes enviados.
function sendWebhook(body: object, opts: { secret?: string; signature?: string } = {}) {
  const raw = JSON.stringify(body);
  return ctx.request
    .post(WEBHOOK)
    .set("Content-Type", "application/json")
    .set("X-Webhook-Secret", opts.secret ?? TEST_WEBHOOK_SECRET)
    .set("X-Webhook-Signature", opts.signature ?? abacatePaySignature(Buffer.from(raw)))
    .send(raw);
}

async function reload(id: string) {
  return await ctx.dataSource.getRepository(Vacancy).findOneByOrFail({ id });
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
  ctx.pixGateway.reset();
  ctx.emailSender.reset();
  const created = await createAdvertiser(ctx.dataSource, ctx.hasher, {
    verification: VerificationStatus.VERIFIED,
    email: `resp_boost_${Date.now()}@test.local`,
  });
  advertiser = created.advertiser;
  responsible = created.responsible;
  jwt = (await loginAs(ctx, responsible.email, DEFAULT_PASSWORD)).token;
});

describe("acelerar vaga — gerar o PIX", () => {
  it("cobra o preço do pacote e devolve copia e cola e QR Code, sem destacar ainda", async () => {
    const vacancy = await openVacancy();

    const res = await requestBoost(vacancy.id, 7).expect(201);

    expect(res.body.data).toMatchObject({
      days: 7,
      amountCents: 490,
      situation: BoostSituation.PENDING,
      boostEndsAt: null,
    });
    expect(res.body.data.brCode).toContain("copia-e-cola");
    expect(res.body.data.qrCodeBase64).toMatch(/^data:image\/png;base64,/);

    const enviado = ctx.pixGateway.created[0];
    expect(enviado.amountCents).toBe(490);
    expect(enviado.externalId).toBe(res.body.data.id);
    expect(enviado.metadata).toEqual({ boostId: res.body.data.id, vacancyId: vacancy.id });

    expect((await reload(vacancy.id)).boostedUntil).toBeNull();
  });

  it("usa o preço do pacote configurado pelo admin", async () => {
    const admin = await createAdmin(ctx.dataSource, ctx.hasher);
    const adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
    await ctx.request
      .patch(`/api/v1/admin/settings/${SettingKey.BOOST_PRICE_15_DAYS}`)
      .set(authHeader(adminJwt))
      .send({ value: "7.50" })
      .expect(200);
    const vacancy = await openVacancy();

    expect((await requestBoost(vacancy.id, 15).expect(201)).body.data.amountCents).toBe(750);
    // Os outros pacotes continuam no padrão.
    expect((await requestBoost(vacancy.id, 30).expect(201)).body.data.amountCents).toBe(1490);
  });

  it("recusa preço de pacote abaixo de R$ 1,00", async () => {
    const admin = await createAdmin(ctx.dataSource, ctx.hasher);
    const adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
    await ctx.request
      .patch(`/api/v1/admin/settings/${SettingKey.BOOST_PRICE_7_DAYS}`)
      .set(authHeader(adminJwt))
      .send({ value: "0.50" })
      .expect(400);
  });

  it("só pacotes de 7, 15 ou 30 dias; vaga fora do ar, de outro anunciante ou que acaba antes do pacote é recusada", async () => {
    const vacancy = await openVacancy();
    for (const dias of [0, 1, 10, 31, 7.5]) {
      const res = await requestBoost(vacancy.id, dias).expect(400);
      if (dias === 10) expect(JSON.stringify(res.body)).toMatch(/7, 15 ou 30 dias/);
    }

    const fechada = await openVacancy({ situation: VacancySituation.CLOSED });
    await requestBoost(fechada.id, 7).expect(409);

    const acabando = await openVacancy({ expiresAt: new Date(Date.now() + 10.5 * DAY_MS) });
    const res = await requestBoost(acabando.id, 15).expect(409);
    expect(res.body.message).toMatch(/pacote de até 10 dias/);

    const outro = await createAdvertiser(ctx.dataSource, ctx.hasher, {
      document: "11444777000161",
      email: `resp_outro_${Date.now()}@test.local`,
    });
    const alheia = await createVacancy(ctx.dataSource, outro.advertiser.id, outro.responsible.id, {
      situation: VacancySituation.OPEN,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 60 * DAY_MS),
      slug: `alheia-${Date.now()}`,
    });
    await requestBoost(alheia.id, 7).expect(404);

    expect(ctx.pixGateway.created).toHaveLength(0);
  });

  it("sem gateway configurado responde 503; Abacate Pay fora do ar responde 502", async () => {
    const vacancy = await openVacancy();

    ctx.pixGateway.available = false;
    await requestBoost(vacancy.id, 7).expect(503);

    ctx.pixGateway.available = true;
    ctx.pixGateway.failNext = true;
    await requestBoost(vacancy.id, 7).expect(502);
    expect(await ctx.dataSource.getRepository(VacancyBoost).count()).toBe(0);
  });

  it("exige responsável: 401 sem token", async () => {
    const vacancy = await openVacancy();
    await ctx.request.post(`/api/v1/vacancies/${vacancy.id}/boost`).send({ days: 7 }).expect(401);
  });
});

describe("acelerar vaga — webhook do Abacate Pay", () => {
  it("PIX pago coloca a vaga em destaque, no topo da busca, e avisa o anunciante", async () => {
    const antiga = await openVacancy({ title: "Vaga acelerada", publishedAt: new Date(Date.now() - DAY_MS) });
    await openVacancy({ title: "Vaga mais nova" });
    const pix = (await requestBoost(antiga.id, 7).expect(201)).body.data;
    const boost = await ctx.dataSource.getRepository(VacancyBoost).findOneByOrFail({ id: pix.id });

    await sendWebhook(paidEvent(boost.chargeId)).expect(200);

    const vaga = await reload(antiga.id);
    const fim = vaga.boostedUntil!.getTime();
    expect(fim).toBeGreaterThan(Date.now() + 7 * DAY_MS - 60_000);
    expect(fim).toBeLessThanOrEqual(Date.now() + 7 * DAY_MS);

    const pago = await ctx.dataSource.getRepository(VacancyBoost).findOneByOrFail({ id: pix.id });
    expect(pago.situation).toBe(BoostSituation.PAID);
    expect(pago.paidAt).not.toBeNull();

    const busca = await ctx.request.get("/api/v1/public/vacancies").expect(200);
    expect(busca.body.data.items[0]).toMatchObject({ title: "Vaga acelerada", boosted: true });
    expect(busca.body.data.items[1]).toMatchObject({ title: "Vaga mais nova", boosted: false });

    const avisos = await ctx.dataSource
      .getRepository(Notification)
      .findBy({ accountId: responsible.id, type: NotificationType.VACANCY_BOOSTED });
    expect(avisos).toHaveLength(1);
    expect(ctx.emailSender.sent.map((e) => e.to)).toEqual([responsible.email]);
  });

  it("o mesmo pagamento repetido não soma dias de novo", async () => {
    const vacancy = await openVacancy();
    const pix = (await requestBoost(vacancy.id, 7).expect(201)).body.data;
    const { chargeId } = await ctx.dataSource.getRepository(VacancyBoost).findOneByOrFail({ id: pix.id });

    await sendWebhook(paidEvent(chargeId)).expect(200);
    const primeiro = (await reload(vacancy.id)).boostedUntil;
    await sendWebhook(paidEvent(chargeId)).expect(200);
    await sendWebhook(paidEvent(chargeId, "log_reenvio_manual")).expect(200);

    expect((await reload(vacancy.id)).boostedUntil).toEqual(primeiro);
  });

  it("um segundo destaque pago começa quando o primeiro acaba", async () => {
    const vacancy = await openVacancy();
    const repo = ctx.dataSource.getRepository(VacancyBoost);
    const a = (await requestBoost(vacancy.id, 7).expect(201)).body.data;
    await sendWebhook(paidEvent((await repo.findOneByOrFail({ id: a.id })).chargeId)).expect(200);
    const fimA = (await reload(vacancy.id)).boostedUntil!.getTime();

    const b = (await requestBoost(vacancy.id, 15).expect(201)).body.data;
    await sendWebhook(paidEvent((await repo.findOneByOrFail({ id: b.id })).chargeId)).expect(200);

    expect((await reload(vacancy.id)).boostedUntil!.getTime()).toBe(fimA + 15 * DAY_MS);
  });

  it("o destaque não passa do fim da vaga", async () => {
    const expiresAt = new Date(Date.now() + 10 * DAY_MS + 60_000);
    const vacancy = await openVacancy({ expiresAt });
    const repo = ctx.dataSource.getRepository(VacancyBoost);
    const a = (await requestBoost(vacancy.id, 7).expect(201)).body.data;
    // Enquanto o PIX esperava, outro destaque já tinha sido pago.
    await ctx.dataSource.getRepository(Vacancy).update({ id: vacancy.id }, { boostedUntil: new Date(Date.now() + 5 * DAY_MS) });

    await sendWebhook(paidEvent((await repo.findOneByOrFail({ id: a.id })).chargeId)).expect(200);

    expect((await reload(vacancy.id)).boostedUntil!.getTime()).toBe(expiresAt.getTime());
  });

  it("recusa segredo errado, assinatura errada ou corpo alterado, sem aplicar nada", async () => {
    const vacancy = await openVacancy();
    const pix = (await requestBoost(vacancy.id, 7).expect(201)).body.data;
    const { chargeId } = await ctx.dataSource.getRepository(VacancyBoost).findOneByOrFail({ id: pix.id });
    const evento = paidEvent(chargeId);

    await sendWebhook(evento, { secret: "outro-segredo-qualquer-com-32-letras!!" }).expect(401);
    await sendWebhook(evento, { signature: "assinatura-falsa" }).expect(401);
    const assinaturaDeOutroCorpo = abacatePaySignature(Buffer.from(JSON.stringify({ ...evento, id: "x" })));
    await sendWebhook(evento, { signature: assinaturaDeOutroCorpo }).expect(401);
    await ctx.request.post(WEBHOOK).send(evento).expect(401);

    expect((await reload(vacancy.id)).boostedUntil).toBeNull();
  });

  it("aceita o segredo pela query string, como o Abacate Pay também envia", async () => {
    const vacancy = await openVacancy();
    const pix = (await requestBoost(vacancy.id, 7).expect(201)).body.data;
    const { chargeId } = await ctx.dataSource.getRepository(VacancyBoost).findOneByOrFail({ id: pix.id });
    const raw = JSON.stringify(paidEvent(chargeId));

    await ctx.request
      .post(`${WEBHOOK}?webhookSecret=${encodeURIComponent(TEST_WEBHOOK_SECRET)}`)
      .set("Content-Type", "application/json")
      .set("X-Webhook-Signature", abacatePaySignature(Buffer.from(raw)))
      .send(raw)
      .expect(200);

    expect((await reload(vacancy.id)).boostedUntil).not.toBeNull();
  });

  it("evento de outra cobrança ou de outro tipo responde 200 e é ignorado", async () => {
    await sendWebhook(paidEvent("pix_char_que_nao_existe")).expect(200);
    await sendWebhook({ id: "log_1", event: "checkout.completed", data: {} }).expect(200);
  });
});

describe("acelerar vaga — estado e confirmação pela consulta", () => {
  it("sem webhook, a consulta confere com o Abacate Pay e aplica o destaque", async () => {
    const vacancy = await openVacancy();
    const pix = (await requestBoost(vacancy.id, 7).expect(201)).body.data;

    let status = await ctx.request.get(`/api/v1/vacancies/${vacancy.id}/boost`).set(authHeader(jwt)).expect(200);
    expect(status.body.data).toMatchObject({ boosted: false, available: true });
    expect(status.body.data.packages).toEqual([
      { days: 7, amountCents: 490, fits: true },
      { days: 15, amountCents: 890, fits: true },
      { days: 30, amountCents: 1490, fits: true },
    ]);
    expect(status.body.data.pending.id).toBe(pix.id);

    const { chargeId } = await ctx.dataSource.getRepository(VacancyBoost).findOneByOrFail({ id: pix.id });
    ctx.pixGateway.pay(chargeId);

    status = await ctx.request.get(`/api/v1/vacancies/${vacancy.id}/boost`).set(authHeader(jwt)).expect(200);
    expect(status.body.data.boosted).toBe(true);
    expect(status.body.data.pending).toBeNull();
    expect(status.body.data.maxDays).toBeLessThanOrEqual(30);
  });

  it("marca o pacote que passa do fim da vaga como fora de alcance", async () => {
    const vacancy = await openVacancy({ expiresAt: new Date(Date.now() + 20.5 * DAY_MS) });

    const status = await ctx.request.get(`/api/v1/vacancies/${vacancy.id}/boost`).set(authHeader(jwt)).expect(200);

    expect(status.body.data.maxDays).toBe(20);
    expect(status.body.data.packages.map((p: { days: number; fits: boolean }) => [p.days, p.fits])).toEqual([
      [7, true],
      [15, true],
      [30, false],
    ]);
  });
});
