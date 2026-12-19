import { Router } from "express";
import { Container } from "../../shared/container";
import { authorize } from "../auth/middleware/authorize";
import { AccountRole } from "../auth/types/AccountRole";

// RF38: cadastro pelo administrador. Montado em /api/v1/admin/sponsorships.
export function sponsorshipAdminRoutes(container: Container): Router {
  const router = Router();
  const sponsorships = container.sponsorshipController;

  router.use(container.authenticate, authorize(AccountRole.ADMIN));

  /**
   * @swagger
   * /api/v1/admin/sponsorships:
   *   get:
   *     tags: [Patrocínios]
   *     summary: Listar patrocínios (RF38)
   *     description: Todos os patrocínios, com `activeToday` indicando se está no ar hoje.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
   *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
   *     responses:
   *       200: { description: Patrocínios }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   *   post:
   *     tags: [Patrocínios]
   *     summary: Cadastrar patrocínio (RF38)
   *     description: >
   *       Registra o que foi negociado fora do site. O período é em dias no
   *       fuso de negócio, inclusivo. Imagem e link só `https://`, e o link
   *       não pode apontar para o próprio site (vaga se publica pelo fluxo
   *       normal).
   *     security: [{ bearerAuth: [] }]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema: { $ref: "#/components/schemas/CreateSponsorship" }
   *     responses:
   *       201: { description: Patrocínio cadastrado }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   */
  router.get("/", sponsorships.listController);
  router.post("/", sponsorships.createController);

  /**
   * @swagger
   * /api/v1/admin/sponsorships/{id}:
   *   get:
   *     tags: [Patrocínios]
   *     summary: Ver um patrocínio
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
   *     responses:
   *       200: { description: Patrocínio }
   *       404: { $ref: "#/components/responses/NotFound" }
   *   patch:
   *     tags: [Patrocínios]
   *     summary: Alterar um patrocínio
   *     description: Para terminar antes, encurte `endsOn`.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema: { $ref: "#/components/schemas/UpdateSponsorship" }
   *     responses:
   *       200: { description: Patrocínio alterado }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       404: { $ref: "#/components/responses/NotFound" }
   *   delete:
   *     tags: [Patrocínios]
   *     summary: Remover um patrocínio cadastrado por engano
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
   *     responses:
   *       204: { description: Removido }
   *       404: { $ref: "#/components/responses/NotFound" }
   */
  router.get("/:id", sponsorships.getController);
  router.patch("/:id", sponsorships.updateController);
  router.delete("/:id", sponsorships.removeController);

  return router;
}

// RF38: exibição pública, sem login. Montado em /api/v1/public/sponsorships.
// Nenhuma rota de vaga chama este service: patrocínio nunca aparece na
// página da vaga nem no fluxo de candidatura (SRS 2.4).
export function publicSponsorshipRoutes(container: Container): Router {
  const router = Router();
  const sponsorships = container.sponsorshipController;

  /**
   * @swagger
   * /api/v1/public/sponsorships:
   *   get:
   *     tags: [Patrocínios]
   *     summary: Patrocínios no ar hoje (RF38)
   *     description: >
   *       Só os patrocínios dentro do período, sempre com `label:
   *       "Patrocinado"`. Não traz valor nem quem cadastrou. O front não deve
   *       exibi-los na página de vaga nem no fluxo de candidatura.
   *     parameters:
   *       - in: query
   *         name: position
   *         schema: { type: string, enum: [topo, lateral, rodape] }
   *     responses:
   *       200: { description: Patrocínios ativos }
   *       400: { $ref: "#/components/responses/BadRequest" }
   */
  router.get("/", sponsorships.publicListController);

  return router;
}
