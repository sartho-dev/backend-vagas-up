// POR QUE EXISTE: o patrocínio é receita, mas a RF38 e a seção 2.4 do SRS
// limitam onde e quando ele aparece: só no período contratado, sempre
// marcado como "Patrocinado", nunca na página de uma vaga e nunca como atalho
// para divulgar vaga.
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
import { config } from "@/shared/config";
import { businessDate } from "@/shared/services/BusinessDate";
import { VerificationStatus } from "@/modules/advertiser/types/AdvertiserEnums";
import {
  VacancyModality,
  VacancySituation,
} from "@/modules/vacancy/types/VacancyEnums";
import { EducationLevel } from "@/modules/student/types/StudentEnums";
import { Sponsorship } from "@/modules/sponsorship/schema/Sponsorship.schema";

const ADMIN = "/api/v1/admin/sponsorships";
const PUBLIC = "/api/v1/public/sponsorships";
const DAY_MS = 24 * 60 * 60 * 1000;

let ctx: TestContext;
let adminId: string;
let adminJwt: string;

function day(offsetDays: number): string {
  return businessDate(new Date(Date.now() + offsetDays * DAY_MS), config.timezone);
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    sponsor: "Papelaria Central",
    imageUrl: "https://cdn.exemplo.com.br/banner.png",
    link: "https://papelariacentral.com.br",
    position: "topo",
    startsOn: day(-1),
    endsOn: day(10),
    monthlyValue: 150,
    ...overrides,
  };
}

function create(body: Record<string, unknown>, token = adminJwt) {
  return ctx.request.post(ADMIN).set(authHeader(token)).send(body);
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
  const admin = await createAdmin(ctx.dataSource, ctx.hasher);
  adminId = admin.id;
  adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
});

describe("RF38 — cadastro pelo administrador", () => {
  it("cadastra com autor, valor e período, e mostra se está no ar hoje", async () => {
    const res = await create(payload()).expect(201);

    expect(res.body.data).toMatchObject({
      sponsor: "Papelaria Central",
      position: "topo",
      monthlyValue: 150,
      createdBy: adminId,
      activeToday: true,
    });

    const list = await ctx.request.get(ADMIN).set(authHeader(adminJwt)).expect(200);
    expect(list.body.data.total).toBe(1);
  });

  it("recusa fim antes do início, http, posição inválida e campos desconhecidos", async () => {
    await create(payload({ startsOn: day(5), endsOn: day(1) })).expect(400);
    await create(payload({ imageUrl: "http://cdn.exemplo.com.br/a.png" })).expect(400);
    await create(payload({ link: "javascript:alert(1)" })).expect(400);
    await create(payload({ position: "meio" })).expect(400);
    await create(payload({ startsOn: "2026-02-30" })).expect(400);
    await create(payload({ label: "Anúncio" })).expect(400);
    await create(payload({ monthlyValue: -1 })).expect(400);

    expect(await ctx.dataSource.getRepository(Sponsorship).count()).toBe(0);
  });

  it("o link não pode apontar para o próprio site (vaga não se divulga pelo patrocínio)", async () => {
    const own = new URL("/vagas/estagio-centro-abc123", config.appBaseUrl).toString();
    const res = await create(payload({ link: own.replace(/^http:/, "https:") })).expect(400);

    expect(JSON.stringify(res.body)).toMatch(/fluxo normal/);
  });

  it("altera parcialmente conferindo o período contra o valor gravado, e remove", async () => {
    const created = await create(payload({ startsOn: day(0), endsOn: day(10) })).expect(201);
    const id = created.body.data.id;

    await ctx.request
      .patch(`${ADMIN}/${id}`)
      .set(authHeader(adminJwt))
      .send({ endsOn: day(-1) })
      .expect(400);

    const updated = await ctx.request
      .patch(`${ADMIN}/${id}`)
      .set(authHeader(adminJwt))
      .send({ position: "rodape", monthlyValue: null })
      .expect(200);
    expect(updated.body.data).toMatchObject({
      position: "rodape",
      monthlyValue: null,
      // RNF07: a alteração registra quem fez.
      updatedBy: adminId,
    });

    await ctx.request.delete(`${ADMIN}/${id}`).set(authHeader(adminJwt)).expect(204);
    await ctx.request.delete(`${ADMIN}/${id}`).set(authHeader(adminJwt)).expect(404);
    await ctx.request.get(`${ADMIN}/nao-e-uuid`).set(authHeader(adminJwt)).expect(400);
  });

  it("só admin: 401 sem token e 403 para candidato e responsável", async () => {
    const student = await createStudent(ctx.dataSource, ctx.hasher);
    const studentJwt = (await loginAs(ctx, student.email, DEFAULT_PASSWORD)).token;
    const { responsible } = await createAdvertiser(ctx.dataSource, ctx.hasher);
    const responsibleJwt = (await loginAs(ctx, responsible.email, DEFAULT_PASSWORD)).token;

    await ctx.request.get(ADMIN).expect(401);
    await ctx.request.get(ADMIN).set(authHeader(studentJwt)).expect(403);
    await create(payload(), responsibleJwt).expect(403);
  });
});

describe("RF38 — exibição pública", () => {
  it("só devolve o que está no período, com o rótulo Patrocinado e sem valor nem autor", async () => {
    await create(payload({ sponsor: "No ar", startsOn: day(0), endsOn: day(0) })).expect(201);
    await create(payload({ sponsor: "Acabou ontem", startsOn: day(-10), endsOn: day(-1) })).expect(201);
    await create(payload({ sponsor: "Começa amanhã", startsOn: day(1), endsOn: day(10) })).expect(201);

    const res = await ctx.request.get(PUBLIC).expect(200);

    expect(res.body.data.map((s: { sponsor: string }) => s.sponsor)).toEqual(["No ar"]);
    expect(res.body.data[0].label).toBe("Patrocinado");
    expect(res.body.data[0]).not.toHaveProperty("monthlyValue");
    expect(res.body.data[0]).not.toHaveProperty("createdBy");
  });

  it("filtra por posição e recusa posição inválida", async () => {
    await create(payload({ sponsor: "Topo", position: "topo" })).expect(201);
    await create(payload({ sponsor: "Lateral", position: "lateral" })).expect(201);

    const res = await ctx.request.get(`${PUBLIC}?position=lateral`).expect(200);
    expect(res.body.data.map((s: { sponsor: string }) => s.sponsor)).toEqual(["Lateral"]);

    await ctx.request.get(`${PUBLIC}?position=meio`).expect(400);
  });

  it("a página de uma vaga nunca contém patrocínio", async () => {
    await create(payload({ sponsor: "Patrocinador Ativo" })).expect(201);
    const { advertiser, responsible } = await createAdvertiser(ctx.dataSource, ctx.hasher, {
      verification: VerificationStatus.VERIFIED,
    });
    await createVacancy(ctx.dataSource, advertiser.id, responsible.id, {
      situation: VacancySituation.OPEN,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY_MS),
      slug: "vaga-sem-patrocinio-abc123",
      title: "Atendente",
      description: "Atendimento ao público no centro da cidade, 30 h semanais.",
      modality: VacancyModality.ON_SITE,
      city: "Campo Grande",
      workHours: 30,
      minEducation: EducationLevel.HIGH_SCHOOL_COMPLETE,
      free: true,
      value: 0,
    });

    const page = await ctx.request
      .get("/api/v1/public/vacancies/vaga-sem-patrocinio-abc123")
      .expect(200);
    const search = await ctx.request.get("/api/v1/public/vacancies").expect(200);

    for (const body of [page.body, search.body]) {
      const text = JSON.stringify(body);
      expect(text).not.toMatch(/Patrocinador Ativo/);
      expect(text).not.toMatch(/Patrocinado/);
      expect(text).not.toMatch(/sponsor/i);
    }
  });
});
