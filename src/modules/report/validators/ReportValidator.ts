import { z } from "zod";
import { ReportDecision, ReportReason } from "../types/ReportEnums";

// RF31: a vaga é apontada pelo id; motivo é a lista fechada do SRS e a
// descrição é opcional. `.strict()` recusa campos que o cliente não pode
// controlar (situação, resolvedor, datas).
export const createReportSchema = z
  .object({
    vacancyId: z.uuid("Vaga inválida"),
    reason: z.enum(ReportReason, { error: "Motivo de denúncia inválido" }),
    description: z
      .string()
      .trim()
      .max(2000, "A descrição deve ter no máximo 2000 caracteres")
      .nullable()
      .optional(),
  })
  .strict();

export const reportVacancyIdParamSchema = z.object({
  vacancyId: z.uuid("Vaga inválida"),
});

// Fila do admin: paginação de 20 em 20, como a fila de pagamentos.
export const reportQueueQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

// RN-V8: procedente encerra a vaga; improcedente a devolve para aberta.
// `deactivateAdvertiser` só faz sentido no procedente — mandá-lo no
// improcedente é 400, para o admin não achar que desativou alguém.
export const judgeReportsSchema = z
  .object({
    decision: z.enum(
      [ReportDecision.UPHELD, ReportDecision.DISMISSED],
      { error: "Decisão inválida" },
    ),
    deactivateAdvertiser: z.boolean().default(false),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.decision === ReportDecision.DISMISSED &&
      data.deactivateAdvertiser
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["deactivateAdvertiser"],
        message:
          "Só é possível desativar o anunciante quando a denúncia é procedente",
      });
    }
  });

export type CreateReportInput = z.infer<typeof createReportSchema>;
export type ReportQueueQuery = z.infer<typeof reportQueueQuerySchema>;
export type JudgeReportsInput = z.infer<typeof judgeReportsSchema>;
