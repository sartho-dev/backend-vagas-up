import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from "typeorm";
import { AccountRole } from "../../auth/types/AccountRole";
import { NotificationType } from "../types/NotificationEnums";

// RF35: notificação do sino. O destinatário é POLIMÓRFICO (candidato ou
// responsável), sem FK, pela mesma decisão D1 de `sessions`,
// `application_history` e `reports`: não existe tabela única de usuários.
// `account_role` diz em qual tabela procurar o e-mail na hora do envio.
@Entity("notifications")
@Index("IDX_notifications_account_created_at_id", [
  "accountId",
  "accountRole",
  "createdAt",
  "id",
])
@Index("IDX_notifications_account_read_at", [
  "accountId",
  "accountRole",
  "readAt",
])
export class Notification {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "account_id", type: "uuid" })
  accountId: string;

  @Column({
    name: "account_role",
    type: "enum",
    enum: AccountRole,
    enumName: "notification_account_role_enum",
  })
  accountRole: AccountRole;

  @Column({
    name: "type",
    type: "enum",
    enum: NotificationType,
    enumName: "notification_type_enum",
  })
  type: NotificationType;

  @Column({ name: "text", type: "text" })
  text: string;

  @Column({ name: "link", type: "varchar", length: 500, nullable: true })
  link: string | null;

  // RF35: nulo = ainda não lida. Marcar como lida só preenche a data; o
  // histórico não é apagado.
  @Column({ name: "read_at", type: "timestamptz", nullable: true })
  readAt: Date | null;

  @Column({ name: "created_at", type: "timestamptz", default: () => "now()" })
  createdAt: Date;
}
