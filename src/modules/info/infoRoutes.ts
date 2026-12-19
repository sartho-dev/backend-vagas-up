import { Router } from "express";
import { Container } from "../../shared/container";

// RF36 / RF40: páginas públicas. SEM `authenticate`: respondem sem token.
export function infoRoutes(container: Container): Router {
  const router = Router();
  const info = container.infoController;

  /**
   * @swagger
   * /api/v1/public/safety-center:
   *   get:
   *     tags: [Páginas públicas]
   *     summary: Central de Segurança (RF36)
   *     description: >
   *       Dicas para candidatos e anunciantes: como reconhecer golpes, nunca
   *       pagar taxa, como verificar a outra parte, cuidado com links e
   *       arquivos, o que o site guarda e o que não guarda, e como denunciar.
   *       Sem login. O caminho da página no front (`/central-de-seguranca`)
   *       vem como `safetyCenterUrl` em toda resposta pública de vaga.
   *     responses:
   *       200: { description: Conteúdo estruturado da Central }
   */
  router.get("/safety-center", info.safetyCenterController);

  /**
   * @swagger
   * /api/v1/public/advertise:
   *   get:
   *     tags: [Páginas públicas]
   *     summary: Página "Anuncie aqui" (RF40)
   *     description: >
   *       Explica os espaços de patrocínio (topo, lateral, rodapé), as regras
   *       e como contratar, com o contato do administrador lido da
   *       configuração `sponsorship_contact` (nulo se não configurado). Não há
   *       envio de imagem nem pagamento pelo site. Sem login.
   *     responses:
   *       200: { description: Conteúdo da página e contato do administrador }
   */
  router.get("/advertise", info.advertiseController);

  return router;
}
