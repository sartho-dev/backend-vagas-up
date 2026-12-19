import { Router } from "express";
import { Container } from "../../shared/container";
import { authorize } from "../auth/middleware/authorize";
import { AccountRole } from "../auth/types/AccountRole";

// RF43: relatório do administrador. Montado em /api/v1/admin/access-origins.
export function accessOriginAdminRoutes(container: Container): Router {
  const router = Router();
  const origins = container.accessOriginController;

  router.use(container.authenticate, authorize(AccountRole.ADMIN));

  /**
   * @swagger
   * /api/v1/admin/access-origins:
   *   get:
   *     tags: [Origem de acesso]
   *     summary: Visitas e candidaturas por origem (RF43)
   *     description: >
   *       Totais por origem (`?origem=` dos links divulgados) no período,
   *       somando visitas à busca e à página da vaga e candidaturas. Sem
   *       datas, os últimos 30 dias. A contagem é agregada por dia e origem e
   *       não guarda nenhum identificador de pessoa. Recarregar a página
   *       conta de novo: sem identificar ninguém, não há como deduplicar.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - { in: query, name: from, schema: { type: string, format: date } }
   *       - { in: query, name: to, schema: { type: string, format: date } }
   *     responses:
   *       200: { description: Totais por origem }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   */
  router.get("/", origins.summaryController);

  return router;
}
