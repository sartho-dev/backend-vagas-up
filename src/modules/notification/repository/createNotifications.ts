import { EntityManager } from "typeorm";
import { AccountRole } from "../../auth/types/AccountRole";
import { Notification } from "../schema/Notification.schema";
import { NotificationType } from "../types/NotificationEnums";

export type CreateNotificationData = {
  accountId: string;
  accountRole: AccountRole;
  type: NotificationType;
  text: string;
  link?: string | null;
};

// RF35: único ponto que grava notificação. Recebe o EntityManager da ação
// que a originou para que a linha entre na MESMA transação — se a ação
// falhar, não sobra sino avisando de algo que não aconteceu.
export async function createNotifications(
  tm: EntityManager,
  items: CreateNotificationData[],
  now: Date,
): Promise<Notification[]> {
  if (items.length === 0) return [];

  return await tm.save(
    items.map((item) =>
      tm.create(Notification, {
        accountId: item.accountId,
        accountRole: item.accountRole,
        type: item.type,
        text: item.text,
        link: item.link ?? null,
        readAt: null,
        createdAt: now,
      }),
    ),
  );
}
