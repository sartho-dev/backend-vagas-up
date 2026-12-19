import { Router } from "express";
import { Container } from "../../shared/container";
import { authorize } from "../auth/middleware/authorize";
import { AccountRole } from "../auth/types/AccountRole";

// RF42: página de compartilhamento, sem login, fora de /api — é o link que
// circula no WhatsApp e no Instagram. Montado em /compartilhar/vagas.
export function sharePageRoutes(container: Container): Router {
  const router = Router();
  const share = container.shareController;

  /**
   * @swagger
   * /compartilhar/vagas/{slug}:
   *   get:
   *     tags: [Compartilhamento]
   *     summary: Página de compartilhamento da vaga (RF42)
   *     description: >
   *       HTML com metatags Open Graph (título, tipo, cidade e selo de
   *       verificação) para o cartão de prévia do WhatsApp e do Instagram, e
   *       redirecionamento para a página da vaga no front, mantendo
   *       `?origem=`. É o `shareUrl` da resposta pública da vaga. Vaga fora do
   *       ar responde 404 com HTML que leva à busca. Não conta visita (os
   *       primeiros acessos são de robôs de prévia).
   *     parameters:
   *       - { in: path, name: slug, required: true, schema: { type: string } }
   *       - { in: query, name: origem, schema: { type: string } }
   *     responses:
   *       200: { description: HTML com Open Graph, content: { text/html: {} } }
   *       404: { description: Vaga fora do ar, content: { text/html: {} } }
   */
  router.get("/:slug", share.sharePageController);

  return router;
}

// RF42: arte da vaga para o Instagram. Montado em /api/v1/admin/vacancies.
export function shareAdminRoutes(container: Container): Router {
  const router = Router();
  const share = container.shareController;

  router.use(container.authenticate, authorize(AccountRole.ADMIN));

  /**
   * @swagger
   * /api/v1/admin/vacancies/{id}/art:
   *   get:
   *     tags: [Compartilhamento]
   *     summary: Arte da vaga para post ou story (RF42)
   *     description: >
   *       SVG de 1080×1080 (`post`) ou 1080×1920 (`story`) com tipo, título,
   *       cidade, anunciante, selo de verificação e o endereço da vaga. O
   *       painel converte para PNG no navegador para publicar manualmente
   *       (a publicação no Instagram é manual na v1). Só vaga publicada.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
   *       - { in: query, name: format, schema: { type: string, enum: [post, story], default: post } }
   *     responses:
   *       200: { description: Arte em SVG, content: { image/svg+xml: {} } }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   *       404: { $ref: "#/components/responses/NotFound" }
   *       409: { description: Vaga ainda não publicada }
   */
  router.get("/:id/art", share.artController);

  return router;
}
