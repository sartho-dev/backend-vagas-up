import { AccountRole } from "../../auth/types/AccountRole";
import { Notification } from "../schema/Notification.schema";

export type ListNotificationsOptions = {
  accountId: string;
  accountRole: AccountRole;
  page: number;
  limit: number;
  unreadOnly: boolean;
};

export type ListNotificationsResult = {
  items: Notification[];
  total: number;
  unreadCount: number;
};

export type MarkNotificationReadOutcome =
  | { status: "read"; notification: Notification }
  | { status: "not_found" }
  // Existe, mas é de outra conta: a task pede 403, não 404.
  | { status: "forbidden" };

export interface INotificationRepository {
  // RF35: as mais recentes primeiro, com ordem total (`id` desempata).
  // `unreadCount` ignora o filtro: é o número do sino.
  listForAccount(
    options: ListNotificationsOptions,
  ): Promise<ListNotificationsResult>;

  // Idempotente: marcar de novo só devolve a mesma linha.
  markRead(
    id: string,
    accountId: string,
    accountRole: AccountRole,
    now: Date,
  ): Promise<MarkNotificationReadOutcome>;
}
