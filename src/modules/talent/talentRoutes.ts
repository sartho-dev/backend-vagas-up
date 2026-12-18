import { Router } from "express";
import { Container } from "../../shared/container";
import { authorize } from "../auth/middleware/authorize";
import { AccountRole } from "../auth/types/AccountRole";

// RF27: banco de talentos e contato. Tudo aqui é do RESPONSÁVEL autenticado
// e exige anunciante VERIFICADO (RN-V5) — o `authorize` fecha o perfil e o
// service confere a verificação do anunciante a cada chamada.
export function talentRoutes(container: Container): Router {
  const router = Router();
  const talent = container.talentController;

  router.use(container.authenticate, authorize(AccountRole.RESPONSIBLE));

  /**
   * @swagger
   * /api/v1/talent:
   *   get:
   *     tags: [Banco de talentos]
   *     summary: Buscar candidatos (RF27)
   *     description: >
   *       **Só anunciante verificado** (RN-V5): não verificado responde 403.
   *       Só aparecem candidatos ativos com visibilidade `so_verificados` ou
   *       `publico`; `oculto` nunca aparece (RN-C9).
   *
   *       Filtros combináveis: escolaridade (exata), curso (o candidato tem
   *       alguma formação nele), cidade (sem diferenciar maiúsculas),
   *       palavra-chave, habilidade e idioma. A palavra-chave usa busca
   *       textual em português sobre nome, cidade e bio, com o nome pesando
   *       mais; habilidade e idioma comparam o nome sem diferenciar
   *       maiúsculas.
   *
   *       Paginado, 20 por página, mais recentes primeiro (ou por relevância
   *       quando há `keyword`). `limit` não vem da URL.
   *
   *       O resumo traz o cartão do candidato e **não** traz CPF, data de
   *       nascimento, e-mail, telefone nem link de currículo: esses dados
   *       (fora CPF e nascimento, que nunca saem) ficam no perfil completo
   *       (RN-C8).
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: query
   *         name: educationLevel
   *         schema:
   *           type: string
   *           enum: [fundamental_incompleto, fundamental_completo, medio_em_andamento, medio_completo, tecnico_em_andamento, tecnico_completo, superior_em_andamento, superior_completo, pos_graduacao]
   *       - in: query
   *         name: courseId
   *         schema: { type: string, format: uuid }
   *       - in: query
   *         name: city
   *         schema: { type: string, minLength: 2, maxLength: 120 }
   *       - in: query
   *         name: keyword
   *         schema: { type: string, minLength: 2, maxLength: 100 }
   *       - in: query
   *         name: skill
   *         schema: { type: string, minLength: 2, maxLength: 50 }
   *       - in: query
   *         name: language
   *         schema: { type: string, minLength: 2, maxLength: 50 }
   *       - in: query
   *         name: page
   *         schema: { type: integer, minimum: 1, default: 1 }
   *     responses:
   *       200: { description: Candidatos visíveis que casam com os filtros }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403:
   *         description: Token de outro perfil, ou anunciante não verificado (RN-V5)
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   */
  router.get("/", talent.searchController.bind(talent));

  /**
   * @swagger
   * /api/v1/talent/{id}:
   *   get:
   *     tags: [Banco de talentos]
   *     summary: Ver o perfil de um candidato (RF27)
   *     description: >
   *       **Só anunciante verificado** (RN-V5). Devolve o perfil profissional
   *       permitido pela RN-C8: nome, e-mail, telefones (com marca de
   *       WhatsApp), cidade, escolaridade, formações, bio, links, idiomas,
   *       experiências, habilidades e certificações.
   *
   *       **CPF e data de nascimento nunca entram na resposta** — o mapper
   *       não os lê. Candidato `oculto` ou inativo responde **404**, como se
   *       não existisse no banco de talentos.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       200: { description: Perfil do candidato }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403:
   *         description: Token de outro perfil, ou anunciante não verificado (RN-V5)
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   *       404:
   *         description: >
   *           Candidato inexistente ou fora do banco de talentos (oculto ou
   *           inativo — RN-C9)
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   */
  router.get("/:id", talent.getCandidateController.bind(talent));

  /**
   * @swagger
   * /api/v1/talent/{id}/contacts:
   *   post:
   *     tags: [Banco de talentos]
   *     summary: Enviar mensagem de interesse a um candidato (RF27)
   *     description: >
   *       **Só anunciante verificado** (RN-V5). Grava o contato em
   *       `contacts` com o anunciante, o responsável da sessão e o candidato,
   *       e envia um e-mail ao candidato **depois** que o contato é gravado.
   *       Falha no envio de e-mail não desfaz o contato (a notificação no
   *       site é a task 21).
   *
   *       Candidato `oculto` ou inativo responde **404**: não está no banco
   *       de talentos.
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema: { $ref: "#/components/schemas/CreateContact" }
   *     responses:
   *       201: { description: Contato gravado e e-mail disparado }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403:
   *         description: Token de outro perfil, ou anunciante não verificado (RN-V5)
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   *       404:
   *         description: >
   *           Candidato inexistente ou fora do banco de talentos (oculto ou
   *           inativo — RN-C9)
   *         content:
   *           application/json:
   *             schema: { $ref: "#/components/schemas/Error" }
   */
  router.post("/:id/contacts", talent.createContactController.bind(talent));

  return router;
}
