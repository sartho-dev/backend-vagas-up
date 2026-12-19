import { z } from "zod";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Relatório do admin: período em dias (fuso de negócio), inclusivo. Sem
// datas, os últimos 30 dias.
export const accessOriginSummaryQuerySchema = z
  .object({
    from: z.string().regex(DATE, "Use a data no formato AAAA-MM-DD").optional(),
    to: z.string().regex(DATE, "Use a data no formato AAAA-MM-DD").optional(),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "O início do período não pode ser depois do fim",
    path: ["to"],
  });

export type AccessOriginSummaryQuery = z.infer<typeof accessOriginSummaryQuerySchema>;
