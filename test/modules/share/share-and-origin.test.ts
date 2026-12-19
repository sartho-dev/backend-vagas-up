// POR QUE EXISTE: o Instagram é a vitrine (SRS 2.5). A RF42 exige que o link
// da vaga mostre um cartão de prévia com título, tipo, cidade e selo, e que o
// admin consiga gerar a arte do post; a RF43, que o sistema saiba quanto cada
// origem traz SEM identificar quem veio.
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
import { VerificationStatus } from "@/modules/advertiser/types/AdvertiserEnums";
import { Advertiser } from "@/modules/advertiser/schema/Advertiser.schema";
import { Responsible } from "@/modules/advertiser/schema/Responsible.schema";
import {
  VacancyModality,
  VacancySituation,
} from "@/modules/vacancy/types/VacancyEnums";
import { Vacancy } from "@/modules/vacancy/schema/Vacancy.schema";
import { VacancyType } from "@/shared/types/VacancyType";
import { EducationLevel } from "@/modules/student/types/StudentEnums";
import { AccessOriginStat } from "@/modules/origin/schema/AccessOriginStat.schema";

const DAY_MS = 24 * 60 * 60 * 1000;

let ctx: TestContext;
let advertiser: Advertiser;
let responsible: Responsible;
let adminJwt: string;
let seq = 0;

async function openVacancy(overrides: Partial<Vacancy> = {}): Promise<Vacancy> {
  seq += 1;
  return await createVacancy(ctx.dataSource, advertiser.id, responsible.id, {
    situation: VacancySituation.OPEN,
    publishedAt: new Date(),
    expiresAt: new Date(Date.now() + 30 * DAY_MS),
    slug: `vendedor-centro-${seq}a1b2`,
    title: "Vendedor no Centro",
    type: VacancyType.EMPLOYMENT,
    description: "Atendimento e vendas no comércio do centro, 30 h semanais.",
    modality: VacancyModality.ON_SITE,
    city: "Campo Grande",
    workHours: 30,
    minEducation: EducationLevel.HIGH_SCHOOL_COMPLETE,
    free: true,
    value: 0,
    ...overrides,
  });
}

async function stats(): Promise<AccessOriginStat[]> {
  return await ctx.dataSource
    .getRepository(AccessOriginStat)
    .find({ order: { origin: "ASC" } });
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
  const created = await createAdvertiser(ctx.dataSource, ctx.hasher, {
    verification: VerificationStatus.VERIFIED,
    displayName: "Loja <Centro> & Cia",
  });
  advertiser = created.advertiser;
  responsible = created.responsible;
  const admin = await createAdmin(ctx.dataSource, ctx.hasher);
  adminJwt = (await loginAs(ctx, admin.email, DEFAULT_PASSWORD)).token;
});

describe("RF42 — cartão de prévia (Open Graph)", () => {
  it("a página de compartilhamento traz título, tipo, cidade e selo, e redireciona mantendo a origem", async () => {
    const vacancy = await openVacancy();

    const res = await ctx.request
      .get(`/compartilhar/vagas/${vacancy.slug}?origem=Instagram`)
      .expect(200)
      .expect("Content-Type", /text\/html/);

    const html = res.text;
    expect(html).toContain(
      '<meta property="og:title" content="Vendedor no Centro · Emprego · Campo Grande">',
    );
    expect(html).toMatch(/og:description" content="[^"]*Emprego em Campo Grande/);
    expect(html).toMatch(/og:description" content="[^"]*✔ Anunciante verificado/);
    // Texto do anunciante entra escapado.
    expect(html).toContain("Loja &lt;Centro&gt; &amp; Cia");
    expect(html).not.toContain("<Centro>");

    const target = `${config.appBaseUrl}/vagas/${vacancy.slug}?origem=instagram`;
    expect(html).toContain(`<meta property="og:url" content="${target}">`);
    expect(html).toContain(`<meta http-equiv="refresh" content="0; url=${target}">`);
  });

  it("anunciante não verificado não ganha selo", async () => {
    await ctx.dataSource
      .getRepository(Advertiser)
      .update({ id: advertiser.id }, { verification: VerificationStatus.PENDING });
    const vacancy = await openVacancy();

    const res = await ctx.request.get(`/compartilhar/vagas/${vacancy.slug}`).expect(200);

    expect(res.text).not.toContain("verificado");
  });

  it("vaga fora do ar responde 404 com HTML que leva à busca, e não conta visita", async () => {
    const closed = await openVacancy({ situation: VacancySituation.CLOSED });

    const res = await ctx.request
      .get(`/compartilhar/vagas/${closed.slug}?origem=whatsapp`)
      .expect(404)
      .expect("Content-Type", /text\/html/);
    expect(res.text).toContain(`${config.appBaseUrl}/vagas?origem=whatsapp`);

    await ctx.request.get("/compartilhar/vagas/SLUG_INVALIDO").expect(404);
    expect(await stats()).toHaveLength(0);
  });

  it("a página pública da vaga devolve o shareUrl", async () => {
    const vacancy = await openVacancy();

    const res = await ctx.request
      .get(`/api/v1/public/vacancies/${vacancy.slug}`)
      .expect(200);

    expect(res.body.data.shareUrl).toBe(
      `${config.shareBaseUrl}/compartilhar/vagas/${vacancy.slug}`,
    );
  });
});

describe("RF42 — arte da vaga para o Instagram", () => {
  it("gera SVG 1080×1080 (post) e 1080×1920 (story) com o conteúdo da vaga", async () => {
    const vacancy = await openVacancy({
      title: "Auxiliar <administrativo> com um título bem comprido para quebrar linhas",
    });

    const post = await ctx.request
      .get(`/api/v1/admin/vacancies/${vacancy.id}/art`)
      .set(authHeader(adminJwt))
      .expect(200)
      .expect("Content-Type", /image\/svg\+xml/);
    const postSvg = post.body.toString();
    expect(postSvg).toContain('width="1080" height="1080"');
    expect(postSvg).toContain("Emprego");
    expect(postSvg).toContain("Campo Grande");
    expect(postSvg).toContain("✔ Anunciante verificado");
    expect(postSvg).toContain(`/vagas/${vacancy.slug}`);
    expect(postSvg).toContain("&lt;administrativo&gt;");

    const story = await ctx.request
      .get(`/api/v1/admin/vacancies/${vacancy.id}/art?format=story`)
      .set(authHeader(adminJwt))
      .expect(200);
    expect(story.body.toString()).toContain('width="1080" height="1920"');
  });

  it("rascunho responde 409, formato inválido 400 e só admin acessa", async () => {
    const draft = await createVacancy(ctx.dataSource, advertiser.id, responsible.id);
    const vacancy = await openVacancy();
    const responsibleJwt = (await loginAs(ctx, responsible.email, DEFAULT_PASSWORD)).token;

    await ctx.request
      .get(`/api/v1/admin/vacancies/${draft.id}/art`)
      .set(authHeader(adminJwt))
      .expect(409);
    await ctx.request
      .get(`/api/v1/admin/vacancies/${vacancy.id}/art?format=gif`)
      .set(authHeader(adminJwt))
      .expect(400);
    await ctx.request.get(`/api/v1/admin/vacancies/${vacancy.id}/art`).expect(401);
    await ctx.request
      .get(`/api/v1/admin/vacancies/${vacancy.id}/art`)
      .set(authHeader(responsibleJwt))
      .expect(403);
  });
});

describe("RF43 — origem de acesso", () => {
  it("conta visitas na busca e na página da vaga por origem, normalizando o marcador", async () => {
    const vacancy = await openVacancy();

    await ctx.request.get("/api/v1/public/vacancies?origem=instagram").expect(200);
    await ctx.request
      .get(`/api/v1/public/vacancies/${vacancy.slug}?origem=Instagram`)
      .expect(200);
    await ctx.request
      .get(`/api/v1/public/vacancies/${vacancy.slug}?origem=whatsapp`)
      .expect(200);

    const rows = await stats();
    expect(rows.map((r) => [r.origin, r.visits, r.applications])).toEqual([
      ["instagram", 2, 0],
      ["whatsapp", 1, 0],
    ]);
  });

  it("marcador inválido é ignorado sem quebrar a página, e sem marcador nada é contado", async () => {
    const vacancy = await openVacancy();

    await ctx.request
      .get(`/api/v1/public/vacancies/${vacancy.slug}?origem=<script>`)
      .expect(200);
    await ctx.request.get(`/api/v1/public/vacancies/${vacancy.slug}`).expect(200);
    await ctx.request
      .get(`/api/v1/public/vacancies/inexistente-zzz999?origem=instagram`)
      .expect(404);

    expect(await stats()).toHaveLength(0);
  });

  it("conta a candidatura pela origem informada, sem gravá-la na candidatura", async () => {
    const vacancy = await openVacancy();
    const student = await createStudent(ctx.dataSource, ctx.hasher, {
      cpf: "52998224725",
      email: `origem_${Date.now()}@test.local`,
    });
    const token = (await loginAs(ctx, student.email, DEFAULT_PASSWORD)).token;

    const res = await ctx.request
      .post("/api/v1/students/me/applications")
      .set(authHeader(token))
      .send({ vacancyId: vacancy.id, origem: "instagram" })
      .expect(201);

    expect(res.body.data).not.toHaveProperty("origem");
    const rows = await stats();
    expect(rows.map((r) => [r.origin, r.visits, r.applications])).toEqual([
      ["instagram", 0, 1],
    ]);
  });

  it("a tabela não tem coluna que identifique pessoa", async () => {
    const columns: { column_name: string }[] = await ctx.dataSource.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'access_origin_stats' ORDER BY column_name`,
    );
    expect(columns.map((c) => c.column_name)).toEqual([
      "applications",
      "day",
      "origin",
      "visits",
    ]);
  });

  it("relatório do admin soma por origem no período e exige admin", async () => {
    const vacancy = await openVacancy();
    for (let i = 0; i < 3; i += 1) {
      await ctx.request
        .get(`/api/v1/public/vacancies/${vacancy.slug}?origem=instagram`)
        .expect(200);
    }
    await ctx.request.get("/api/v1/public/vacancies?origem=whatsapp").expect(200);

    const res = await ctx.request
      .get("/api/v1/admin/access-origins")
      .set(authHeader(adminJwt))
      .expect(200);
    expect(res.body.data.origins).toEqual([
      { origin: "instagram", visits: 3, applications: 0 },
      { origin: "whatsapp", visits: 1, applications: 0 },
    ]);

    const empty = await ctx.request
      .get("/api/v1/admin/access-origins?from=2020-01-01&to=2020-01-31")
      .set(authHeader(adminJwt))
      .expect(200);
    expect(empty.body.data.origins).toEqual([]);

    await ctx.request
      .get("/api/v1/admin/access-origins?from=2020-02-01&to=2020-01-01")
      .set(authHeader(adminJwt))
      .expect(400);
    await ctx.request.get("/api/v1/admin/access-origins").expect(401);
  });
});
