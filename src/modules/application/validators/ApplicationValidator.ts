import { z } from "zod";
import { ApplicationSituation } from "../types/ApplicationEnums";

// RF15: o candidato aponta só a vaga. Situação e datas são do servidor, e
// o `.strict()` recusa qualquer tentativa de mandá-las no corpo.
export const createApplicationSchema = z
  .object({
    vacancyId: z.uuid("Id de vaga inválido"),
    // RF43: a origem do link pelo qual a pessoa chegou, que o front guarda e
    // repassa. Só entra na contagem agregada — não é gravada na candidatura.
    // Valor fora do padrão é ignorado, não recusado.
    origem: z.string().max(60).optional(),
  })
  .strict();

export const applicationIdParamSchema = z.object({
  id: z.uuid("Id de candidatura inválido"),
});

// RF26 / RN-C6: o anunciante só faz as transições que não são cancelamento
// (só o candidato cancela). A lista é fechada: `em_analise` é estado inicial
// e `cancelada` é exclusiva do candidato/sistema. Transições fora da ordem
// (ex.: em_analise → aprovada) passam pelo Zod e caem em 409 no service,
// porque o estado atual é dado do banco, não do corpo.
export const updateApplicationSituationSchema = z
  .object({
    situation: z.enum(
      [
        ApplicationSituation.INTERVIEW,
        ApplicationSituation.APPROVED,
        ApplicationSituation.REJECTED,
      ],
      { error: "Situação de candidatura inválida" },
    ),
    note: z
      .string()
      .trim()
      .max(2000, "A observação deve ter no máximo 2000 caracteres")
      .nullable()
      .optional(),
  })
  .strict();

// RF26: a candidatura é acessada pela vaga do anunciante, e o id da vaga
// precisa ser UUID antes de chegar ao banco.
export const advertiserApplicationParamsSchema = z.object({
  id: z.uuid("Vaga inválida"),
  applicationId: z.uuid("Candidatura inválida"),
});

export const advertiserVacancyApplicationsParamsSchema = z.object({
  id: z.uuid("Vaga inválida"),
});

export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
export type UpdateApplicationSituationInput = z.infer<
  typeof updateApplicationSituationSchema
>;
