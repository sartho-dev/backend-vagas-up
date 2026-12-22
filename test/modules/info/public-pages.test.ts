// POR QUE EXISTE: a Central de Segurança (RF36) e o "Anuncie aqui" (RF40)
// precisam abrir para qualquer visitante, sem login, e o contato do
// "Anuncie aqui" vem da configuração que o admin edita.
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { createTestContext, TestContext, loginAs, authHeader } from "../../utils/app";
import { truncateAll } from "../../setup/truncate";
import { createAdmin, DEFAULT_PASSWORD } from "../../utils/fixtures";
import { SettingKey } from "@/modules/pricing/types/PricingEnums";

const SAFETY = "/api/v1/public/safety-center";
const ADVERTISE = "/api/v1/public/advertise";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
});

describe("RF36 — Central de Segurança", () => {
  it("responde sem token, com dicas para candidatos e anunciantes", async () => {
    const res = await ctx.request.get(SAFETY).expect(200);
    const data = res.body.data;

    expect(data.title).toBe("Central de Segurança");
    expect(data.audiences.map((a: { id: string }) => a.id)).toEqual([
      "candidatos",
      "anunciantes",
    ]);

    // Os seis temas que a RF36 exige.
    const text = JSON.stringify(data);
    expect(text).toMatch(/golpe/i);
    expect(text).toMatch(/taxa/i);
    expect(text).toMatch(/verific/i);
    expect(text).toMatch(/link/i);
    expect(data.common.map((s: { id: string }) => s.id)).toEqual([
      "guarda",
      "denunciar",
    ]);
  });
});

describe("RF40 — Anuncie aqui", () => {
  it("responde sem token, com os três espaços e as regras, e contato nulo sem configuração", async () => {
    const res = await ctx.request.get(ADVERTISE).expect(200);
    const data = res.body.data;

    expect(data.spaces.map((s: { position: string }) => s.position)).toEqual([
      "topo",
      "lateral",
      "rodape",
    ]);
    expect(data.rules.join(" ")).toMatch(/Patrocinado/);
    expect(data.rules.join(" ")).toMatch(/nunca aparecem dentro da página de uma vaga/i);
    expect(data.contact).toBeNull();
  });

  it("mostra o contato que o administrador configurou", async () => {
    const admin = await createAdmin(ctx.dataSource, ctx.hasher);
    const { token } = await loginAs(ctx, admin.email, DEFAULT_PASSWORD);

    await ctx.request
      .patch(`/api/v1/admin/settings/${SettingKey.SPONSORSHIP_CONTACT}`)
      .set(authHeader(token))
      .send({ value: "WhatsApp (67) 99999-0000" })
      .expect(200);

    const res = await ctx.request.get(ADVERTISE).expect(200);
    expect(res.body.data.contact).toBe("WhatsApp (67) 99999-0000");
  });
});
