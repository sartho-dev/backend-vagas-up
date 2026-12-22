import { z } from "zod";

// RNF04: 20 por página, como na busca pública de vagas. O tamanho não vem da
// URL, e `.strict()` recusa `limit` justamente para `?limit=5000` não virar
// caminho de negação de serviço.
export const PUBLIC_MURAL_PAGE_SIZE = 20;

export const publicMuralQuerySchema = z
  .object({
    page: z.coerce
      .number({ error: "Página inválida" })
      .int("Página inválida")
      .min(1, "Página inválida")
      .default(1),
  })
  .strict();

export type PublicMuralQuery = z.infer<typeof publicMuralQuerySchema>;
