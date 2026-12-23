import { Router } from "express";
import { z } from "zod";
import type { Container } from "../../shared/container";
import { AppDataSource as db } from "../../shared/database/data-source";
import { AppError } from "../../shared/errors/AppError";
import { BcryptPasswordHasher } from "../../shared/services/PasswordHasher";
import { AccountRole, getAuth } from "../auth/types/AccountRole";
import { authorize } from "../auth/middleware/authorize";
import { alertsRouter } from "./vacancies";

export function accountRoutes(container: Container) {
  const router = Router();
  const both = [container.authenticate, authorize(AccountRole.STUDENT, AccountRole.RESPONSIBLE)];
  /**
   * @swagger
   * /api/v1/students/me/vacancy-alert:
   *   get:
   *     tags: [Alertas de vaga]
   *     summary: Filtro do alerta de vaga do candidato
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       200: { description: "Filtro salvo, ou null" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   *   put:
   *     tags: [Alertas de vaga]
   *     summary: Salvar o alerta (assinatura de push e filtro)
   *     description: >
   *       Corpo `{ endpoint, keys: { auth, p256dh }, filters }`. O endpoint
   *       precisa ser de um serviço de push conhecido (FCM, Mozilla, Apple).
   *       503 quando o servidor não tem as chaves VAPID.
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204: { description: Salvo }
   *       400: { description: Assinatura ou filtro inválidos }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   *       503: { description: Push não configurado }
   *   delete:
   *     tags: [Alertas de vaga]
   *     summary: Desligar o alerta
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204: { description: Removido }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { $ref: "#/components/responses/Forbidden" }
   */
  router.use("/students/me/vacancy-alert", container.authenticate, authorize(AccountRole.STUDENT), alertsRouter());
  /**
   * @swagger
   * /api/v1/account:
   *   delete:
   *     tags: [Conta]
   *     summary: Excluir a própria conta
   *     description: >
   *       Candidato ou responsável. Corpo `{ confirm: "EXCLUIR", password }`.
   *       Senha errada responde 403.
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204: { description: Conta excluída }
   *       400: { $ref: "#/components/responses/BadRequest" }
   *       401: { $ref: "#/components/responses/Unauthorized" }
   *       403: { description: Senha incorreta ou perfil sem permissão }
   */
  router.delete("/account", ...both, async (req,res) => {
    const {accountId,role} = getAuth(res);
    const data = z.object({confirm:z.literal("EXCLUIR"),password:z.string().min(1).max(256)}).parse(req.body);
    await db.transaction(async tx => {
      const candidate = role === AccountRole.STUDENT;
      const [owner] = await tx.query(candidate ?
        "SELECT password_hash FROM students WHERE id=$1 AND active FOR UPDATE" :
        "SELECT password_hash,advertiser_id FROM responsibles WHERE id=$1 AND active FOR UPDATE",[accountId]);
      if (!owner || !(await new BcryptPasswordHasher().verify(data.password,owner.password_hash)))
        throw new AppError("Senha incorreta.",403);
      await tx.query("DELETE FROM sessions WHERE account_id=$1 AND account_type=$2",[accountId,role]);
      await tx.query("DELETE FROM single_use_tokens WHERE account_id=$1 AND account_type=$2",[accountId,role]);
      await tx.query("DELETE FROM notifications WHERE account_id=$1 AND account_role=$2",[accountId,role]);
      if (candidate) {
        await tx.query("DELETE FROM contacts WHERE candidate_id=$1", [accountId]);
        await tx.query("DELETE FROM application_history WHERE application_id IN (SELECT id FROM applications WHERE student_id=$1)", [accountId]);
        await tx.query("DELETE FROM applications WHERE student_id=$1", [accountId]);
        await tx.query("DELETE FROM students WHERE id=$1",[accountId]);
      } else {
        await tx.query("SELECT id FROM advertisers WHERE id=$1 FOR UPDATE",[owner.advertiser_id]);
        await tx.query(`UPDATE responsibles SET active=false,name='Conta removida',email=id::text || '@deleted.invalid',
          password_hash='!' WHERE id=$1`,[accountId]);
        if (!(await tx.query("SELECT 1 FROM responsibles WHERE advertiser_id=$1 AND active",[owner.advertiser_id])).length) {
          await tx.query(`UPDATE vacancies SET situation='encerrada',closed_at=now() WHERE advertiser_id=$1 AND situation<>'encerrada'`,[owner.advertiser_id]);
          await tx.query("DELETE FROM single_use_tokens WHERE advertiser_id=$1",[owner.advertiser_id]);
          await tx.query(`UPDATE advertisers SET active=false,display_name='Empresa removida',legal_name=null,
            contact_email='deleted@deleted.invalid',contact_phone='',site=null,document=left(md5(id::text),14),
            rejection_reason=null WHERE id=$1`,[owner.advertiser_id]);
        }
      }
    });
    res.sendStatus(204);
  });
  return router;
}
