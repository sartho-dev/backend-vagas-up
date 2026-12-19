import { Router } from "express";
import { Container } from "../../shared/container";
import { authorize } from "../auth/middleware/authorize";
import { AccountRole } from "../auth/types/AccountRole";

// RF35: o sino é do usuário logado — candidato ou responsável. Administrador
// não tem notificações nesta task; `authorize` fecha o perfil.
export function notificationRoutes(container: Container): Router {
  const router = Router();
  const notifications = container.notificationController;

  router.use(
    container.authenticate,
    authorize(AccountRole.STUDENT, AccountRole.RESPONSIBLE),
  );

  /**
   * @swagger
   * /api/v1/notifications:
   *   get:
   *     tags: [Notificações]
   *     summary: Listar as próprias notificações (RF35)
   *     description: >
   *       Notificações da conta autenticada, da mais recente para a mais
   *       antiga. `unreadOnly=true` devolve só as não lidas; `unreadCount`
   *       é sempre o total do sino, independentemente do filtro.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: query
   *         name: page
   *         schema: { type: integer, minimum: 1, default: 1 }
   *       - in: query
   *         name: limit
   *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
   *       - in: query
   *         name: unreadOnly
   *         schema: { type: boolean, default: false }
   *     responses:
   *       200: { description: Lista de notificações da conta }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   */
  router.get("/", notifications.listController.bind(notifications));

  /**
   * @swagger
   * /api/v1/notifications/{id}/read:
   *   patch:
   *     tags: [Notificações]
   *     summary: Marcar uma notificação como lida (RF35)
   *     description: >
   *       Idempotente: marcar de novo devolve a mesma notificação. Se ela
   *       pertence a outra conta, responde **403** (não 404), conforme o
   *       critério da task; id inexistente responde **404**.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       200: { description: Notificação marcada como lida }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   *       404: { $ref: "#/components/responses/NotFound" }
   */
  router.patch(
    "/:id/read",
    notifications.markReadController.bind(notifications),
  );

  return router;
}
