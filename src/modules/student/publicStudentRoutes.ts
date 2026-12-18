import { Router } from "express";
import { Container } from "../../shared/container";

// RF19 / RN-C9: o mural público de candidatos. Montado em
// `/api/v1/public/students`, FORA de `studentRoutes`: aquele router é o
// cadastro/perfil e o sub-router `/me` exige sessão de candidato. Aqui não há
// `authenticate`, e visitante sem token recebe 200.
export function publicStudentRoutes(container: Container): Router {
  const router = Router();
  const publicStudents = container.publicStudentController;

  /**
   * @swagger
   * /api/v1/public/students:
   *   get:
   *     tags: [Mural público]
   *     summary: Mural público de candidatos (RF19)
   *     description: >
   *       **Sem autenticação:** visitante sem token recebe 200. Só candidatos
   *       ativos com visibilidade `publico` viram cartão (RN-C9). `oculto` e
   *       `so_verificados` não aparecem.
   *
   *       O cartão traz apenas nome abreviado (primeiro nome + inicial do
   *       último sobrenome), foto se houver, cidade, escolaridade e formação
   *       principal. **Nunca** e-mail, telefone, CPF, data de nascimento,
   *       link de currículo, portfólio ou LinkedIn (RN-C9, RN-C10, RN-C11).
   *
   *       "Formação principal": a de maior escolaridade; no empate, a que
   *       está em andamento vence concluída, que vence trancada; depois a de
   *       início mais recente. Candidato sem formação devolve `null`.
   *
   *       `courseTotals` traz cada curso do catálogo com o número de
   *       candidatos ativos com formação nele — incluindo ocultos e `só
   *       verificados`, só como número. Desativados não contam, e duas
   *       formações no mesmo curso contam uma pessoa uma vez.
   *
   *       Paginado, 20 por página, mais recentes primeiro e `id` como
   *       desempate. `limit` não existe na URL (RNF04).
   *     parameters:
   *       - in: query
   *         name: page
   *         schema: { type: integer, minimum: 1, default: 1 }
   *     responses:
   *       200: { description: Cartões públicos e totais por curso }
   *       400: { $ref: "#/components/responses/BadRequest" }
   */
  router.get("/", publicStudents.listMuralController.bind(publicStudents));

  return router;
}
