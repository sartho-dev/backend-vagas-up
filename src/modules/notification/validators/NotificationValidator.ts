import { z } from "zod";

// RF35: filtro opcional de não lidas. A query chega como string; "false"
// precisa continuar falso (coerce.boolean() transformaria em true).
export const listNotificationsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    unreadOnly: z
      .enum(["true", "false"], { error: "Filtro de não lidas inválido" })
      .optional()
      .transform((value) => value === "true"),
  })
  .strict();

export const notificationIdParamSchema = z.object({
  id: z.uuid("Notificação inválida"),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;
