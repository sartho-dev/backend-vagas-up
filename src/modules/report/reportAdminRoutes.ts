import { Router } from "express";
import { Container } from "../../shared/container";
import { authorize } from "../auth/middleware/authorize";
import { AccountRole } from "../auth/types/AccountRole";

// RF31 / RN-V8: fila e julgamento de denúncias no painel do administrador.
// Montado em `/api/v1/admin/reports`; a proteção vale para todas as rotas.
export function reportAdminRoutes(container: Container): Router {
  const router = Router();
  const reports = container.reportController;

  router.use(container.authenticate, authorize(AccountRole.ADMIN));

  /**
   * @swagger
   * /api/v1/admin/reports:
   *   get:
   *     tags: [Administração]
   *     summary: Fila de denúncias abertas (RF31)
   *     description: >
   *       Somente denúncias em `aberta`, da mais antiga para a mais recente
   *       (FIFO), com a vaga e o anunciante carregados. Denúncias já
   *       julgadas saem da fila. O denunciante só aparece aqui — o
   *       anunciante nunca recebe esses dados.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: query
   *         name: page
   *         schema: { type: integer, minimum: 1, default: 1 }
   *       - in: query
   *         name: limit
   *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
   *     responses:
   *       200: { description: Fila de denúncias abertas }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   */
  router.get("/", reports.queueController.bind(reports));

  /**
   * @swagger
   * /api/v1/admin/reports/{vacancyId}/judge:
   *   post:
   *     tags: [Administração]
   *     summary: Julgar denúncias de uma vaga (RF31, RN-V8)
   *     description: >
   *       Resolve **todas** as denúncias abertas da vaga, registrando quem
   *       julgou e quando, e aplica a decisão numa transação só:
   *
   *       - `procedente`: encerra a vaga (final, RN-VG1) e cancela as
   *         candidaturas em andamento com histórico de autor vazio =
   *         sistema (RN-C6, RNF07). `deactivateAdvertiser: true` também
   *         desativa o anunciante; os demais efeitos da desativação são da
   *         task 22.
   *       - `improcedente`: devolve a vaga para `aberta` se estava
   *         `suspensa` e ainda dentro da validade — senão permanece como
   *         está. `deactivateAdvertiser` não é aceito neste caso (400).
   *
   *       Sem denúncias abertas para a vaga responde **409**: duas pessoas
   *       julgando ao mesmo tempo não sobrescrevem a primeira decisão.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: path
   *         name: vacancyId
   *         required: true
   *         schema: { type: string, format: uuid }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema: { $ref: "#/components/schemas/JudgeReports" }
   *     responses:
   *       200: { description: Denúncias julgadas }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   *       404: { $ref: "#/components/responses/NotFound" }
   *       409:
   *         description: Não há denúncias abertas para esta vaga
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   */
  router.post(
    "/:vacancyId/judge",
    reports.judgeController.bind(reports),
  );

  return router;
}
