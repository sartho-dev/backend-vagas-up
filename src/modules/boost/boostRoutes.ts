import { Router } from "express";
import { Container } from "../../shared/container";

// POST /api/v1/webhooks/abacatepay — sem login: quem chama é o Abacate Pay,
// e a prova é o segredo mais a assinatura do corpo.
export function boostWebhookRoutes(container: Container): Router {
  const router = Router();
  const boosts = container.boostController;

  /**
   * @swagger
   * /api/v1/webhooks/abacatepay:
   *   post:
   *     tags: [Acelerar vaga]
   *     summary: Webhook do Abacate Pay
   *     description: >
   *       Recebe o `transparent.completed` do PIX pago e coloca a vaga em
   *       destaque. Confere o segredo (`X-Webhook-Secret` ou
   *       `?webhookSecret=`) e a assinatura HMAC-SHA256 do corpo cru
   *       (`X-Webhook-Signature`). Idempotente: o mesmo pagamento não soma
   *       dias duas vezes. Eventos que não interessam respondem 200.
   *     responses:
   *       200: { description: Recebido }
   *       401: { description: Segredo ou assinatura inválidos }
   *       503: { description: Webhook não configurado no servidor }
   */
  router.post("/abacatepay", boosts.webhookController);

  return router;
}
