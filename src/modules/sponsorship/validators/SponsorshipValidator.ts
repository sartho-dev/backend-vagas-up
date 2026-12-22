import { z } from "zod";
import { config } from "../../../shared/config";
import { SponsorshipPosition } from "../types/SponsorshipEnums";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const dateField = (label: string) =>
  z
    .string()
    .regex(DATE, `${label} deve estar no formato AAAA-MM-DD`)
    .refine(isRealDate, `${label} não é uma data válida`);

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

const httpsUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(500, `${label} deve ter no máximo 500 caracteres`)
    .refine((v) => hostOf(v) !== null && v.startsWith("https://"), {
      message: `${label} deve ser um endereço https:// válido`,
    });

// RF38 / SRS 2.4: o espaço de patrocínio não serve para divulgar vaga — vaga
// se publica pelo fluxo normal e pago. O link não pode apontar para o
// próprio site (onde estão as páginas de vaga).
const sponsorLink = httpsUrl("O link").refine(
  (v) => hostOf(v) !== hostOf(config.appBaseUrl),
  {
    message:
      "O link do patrocínio não pode apontar para o próprio site: vagas são publicadas pelo fluxo normal",
  },
);

const fields = {
  sponsor: z
    .string()
    .trim()
    .min(2, "Informe o nome do patrocinador")
    .max(120, "O nome do patrocinador deve ter no máximo 120 caracteres"),
  imageUrl: httpsUrl("A imagem"),
  link: sponsorLink,
  position: z.enum(SponsorshipPosition, { error: "Posição inválida" }),
  startsOn: dateField("O início"),
  endsOn: dateField("O fim"),
  monthlyValue: z
    .number({ error: "Valor mensal inválido" })
    .min(0, "O valor mensal não pode ser negativo")
    .max(99_999_999.99, "Valor mensal alto demais")
    .refine((v) => Math.round(v * 100) === v * 100, "Use no máximo 2 casas decimais")
    .nullable(),
};

const PERIOD_MESSAGE = "O fim do patrocínio não pode ser antes do início";

export const createSponsorshipSchema = z
  .object({
    ...fields,
    monthlyValue: fields.monthlyValue.optional().default(null),
  })
  .strict()
  .refine((data) => data.endsOn >= data.startsOn, {
    message: PERIOD_MESSAGE,
    path: ["endsOn"],
  });

// O período de um PATCH parcial é conferido no service, contra o valor
// gravado do campo que não veio.
export const updateSponsorshipSchema = z
  .object({
    sponsor: fields.sponsor.optional(),
    imageUrl: fields.imageUrl.optional(),
    link: fields.link.optional(),
    position: fields.position.optional(),
    startsOn: fields.startsOn.optional(),
    endsOn: fields.endsOn.optional(),
    monthlyValue: fields.monthlyValue.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Informe ao menos um campo para alterar",
  });

export const sponsorshipIdParamSchema = z.object({
  id: z.uuid("Patrocínio inválido"),
});

export const listSponsorshipsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const publicSponsorshipsQuerySchema = z
  .object({
    position: z.enum(SponsorshipPosition, { error: "Posição inválida" }).optional(),
  })
  .strict();

export { PERIOD_MESSAGE };
export type CreateSponsorshipInput = z.infer<typeof createSponsorshipSchema>;
export type UpdateSponsorshipInput = z.infer<typeof updateSponsorshipSchema>;
export type ListSponsorshipsQuery = z.infer<typeof listSponsorshipsQuerySchema>;
export type PublicSponsorshipsQuery = z.infer<typeof publicSponsorshipsQuerySchema>;
