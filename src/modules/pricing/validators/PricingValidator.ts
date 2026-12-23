import { z } from "zod";
import { SettingKey } from "../types/PricingEnums";

export const settingKeyParamSchema = z.object({
  key: z.enum(SettingKey, { error: "Chave de configuração inválida" }),
});

// Reais com até dois decimais. Mínimo de R$ 1,00: é o menor PIX que o
// Abacate Pay cobra.
const packagePrice = z
  .string()
  .trim()
  .regex(/^\d{1,5}(\.\d{1,2})?$/, "Use reais com ponto, por exemplo 9.90")
  .refine((v) => Number(v) >= 1, "O preço do pacote é de pelo menos R$ 1,00");

// O valor de cada chave tem regra própria. Uma tabela chave-valor com
// validação genérica aceitaria `javascript:` no link que o site mostra aos
// anunciantes — a mesma armadilha que o campo `site` do anunciante evita.
const settingValueSchemas: Record<SettingKey, z.ZodType<string>> = {
  [SettingKey.ADVERTISER_COMMUNITY_URL]: z
    .string()
    .trim()
    .max(255, "O link deve ter no máximo 255 caracteres")
    .refine(
      (v) => v.startsWith("https://"),
      "O link deve começar com https://",
    ),
  [SettingKey.SPONSORSHIP_CONTACT]: z
    .string()
    .trim()
    .min(1, "Informe o contato")
    .max(255, "O contato deve ter no máximo 255 caracteres"),
  [SettingKey.BOOST_PRICE_7_DAYS]: packagePrice,
  [SettingKey.BOOST_PRICE_15_DAYS]: packagePrice,
  [SettingKey.BOOST_PRICE_30_DAYS]: packagePrice,
};

// `null` apaga a configuração (volta a não configurada). String vazia não é
// aceita: seria "configurado como nada", que a tela não sabe exibir.
export function updateSettingSchemaFor(key: SettingKey) {
  return z.object({ value: settingValueSchemas[key].nullable() }).strict();
}

// Só para o Swagger: o corpo real é validado pelo schema da chave.
export const updateSettingSchema = z
  .object({
    value: z
      .string()
      .max(255)
      .nullable()
      .describe("Valor da configuração; null apaga"),
  })
  .strict();

export type UpdateSettingInput = z.infer<typeof updateSettingSchema>;
