import { Router } from "express";
import { Container } from "../../shared/container";
import { authorize } from "../auth/middleware/authorize";
import { AccountRole } from "../auth/types/AccountRole";

// RF31: denúncia de uma vaga por qualquer usuário logado — candidato ou
// responsável. O administrador não denuncia: `authorize` fecha o perfil.
// O router fica fora de `/vacancies` porque aquele é exclusivo do
// responsável; aqui os dois perfis convivem.
export function reportRoutes(container: Container): Router {
  const router = Router();
  const reports = container.reportController;

  router.use(
    container.authenticate,
    authorize(AccountRole.STUDENT, AccountRole.RESPONSIBLE),
  );

  /**
   * @swagger
   * /api/v1/reports:
   *   post:
   *     tags: [Denúncias]
   *     summary: Denunciar uma vaga (RF31, RN-V7)
   *     description: >
   *       Candidato ou responsável logado denuncia uma vaga, uma única vez
   *       por vaga: a segunda denúncia do mesmo usuário à mesma vaga
   *       responde **409** (garantido também pelo UK (`vaga_id`,
   *       `usuario_id`)). Responsável tentando denunciar vaga do próprio
   *       anunciante recebe **403**.
   *
   *       **RN-V7:** quando a vaga acumula **3 denúncias abertas de usuários
   *       diferentes**, ela passa a `suspensa` na mesma transação e some da
   *       busca e da página pública até o julgamento do administrador.
   *       Menos de 3 denúncias não alteram a situação da vaga.
   *
   *       O denunciante nunca é identificado ao anunciante; não há rota do
   *       anunciante que devolva denúncias.
   *     security: [{ bearerAuth: [] }]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema: { $ref: "#/components/schemas/CreateReport" }
   *     responses:
   *       201: { description: Denúncia registrada }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403:
   *         description: >
   *           Token de administrador, ou responsável denunciando vaga do
   *           próprio anunciante
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   *       404: { $ref: "#/components/responses/NotFound" }
   *       409:
   *         description: Este usuário já denunciou esta vaga
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   */
  router.post("/", reports.createController.bind(reports));

  return router;
}
