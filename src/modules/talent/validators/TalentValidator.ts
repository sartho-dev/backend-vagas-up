import { z } from "zod";
import { EducationLevel } from "../../student/types/StudentEnums";

// RNF04: 20 por página, como a busca pública de vagas (task 15). O tamanho
// não vem da URL — `?limit=5000` continua sendo recusado pelo `.strict()`.
export const TALENT_SEARCH_PAGE_SIZE = 20;

// RF27: filtros opcionais e combináveis. Escolaridade e curso remetem ao
// cadastro/formações do candidato; habilidades e idiomas entram como filtro
// extra (a manutenção dessas tabelas em vez do modelo resumido da v4.9).
export const searchTalentQuerySchema = z
  .object({
    educationLevel: z
      .enum(EducationLevel, { error: "Escolaridade inválida" })
      .optional(),
    courseId: z.uuid("Curso inválido").optional(),
    city: z
      .string()
      .trim()
      .min(2, "A cidade deve ter ao menos 2 caracteres")
      .max(120, "A cidade deve ter no máximo 120 caracteres")
      .optional(),
    keyword: z
      .string()
      .trim()
      .min(2, "A palavra-chave deve ter ao menos 2 caracteres")
      .max(100, "A palavra-chave deve ter no máximo 100 caracteres")
      .optional(),
    skill: z
      .string()
      .trim()
      .min(2, "A habilidade deve ter ao menos 2 caracteres")
      .max(50, "A habilidade deve ter no máximo 50 caracteres")
      .optional(),
    language: z
      .string()
      .trim()
      .min(2, "O idioma deve ter ao menos 2 caracteres")
      .max(50, "O idioma deve ter no máximo 50 caracteres")
      .optional(),
    page: z.coerce
      .number({ error: "Página inválida" })
      .int("Página inválida")
      .min(1, "Página inválida")
      .default(1),
  })
  .strict();

// RF27: O id do candidato é UUID validado antes de chegar ao banco. Um id
// malformado seria erro de tipo no Postgres (500) sem esta trava.
export const talentCandidateIdParamSchema = z.object({
  id: z.uuid("Candidato inválido"),
});

export const createContactSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, "Escreva uma mensagem para o candidato")
      .max(2000, "A mensagem deve ter no máximo 2000 caracteres"),
  })
  .strict();

export type SearchTalentQuery = z.infer<typeof searchTalentQuerySchema>;
export type CreateContactInput = z.infer<typeof createContactSchema>;
