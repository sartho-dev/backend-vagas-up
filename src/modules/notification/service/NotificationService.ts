import { AppError } from "../../../shared/errors/AppError";
import { AccountRole } from "../../auth/types/AccountRole";
import { INotificationRepository } from "../interfaces/INotificationRepository";
import { Notification } from "../schema/Notification.schema";
import {
  NotificationListResult,
  NotificationResult,
} from "../types/NotificationTypes";
import { ListNotificationsQuery } from "../validators/NotificationValidator";

function toResult(notification: Notification): NotificationResult {
  return {
    id: notification.id,
    type: notification.type,
    text: notification.text,
    link: notification.link,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}

export class NotificationService {
  constructor(
    private notifications: INotificationRepository,
    private now: () => Date = () => new Date(),
  ) {}

  // RF35: cada conta só enxerga as próprias notificações. O papel vem da
  // sessão, não do cliente — um candidato não consegue ler o sino de um
  // responsável nem informando outro id.
  async listService(
    accountId: string,
    role: AccountRole,
    query: ListNotificationsQuery,
  ): Promise<NotificationListResult> {
    const { items, total, unreadCount } =
      await this.notifications.listForAccount({
        accountId,
        accountRole: role,
        page: query.page,
        limit: query.limit,
        unreadOnly: query.unreadOnly,
      });

    return {
      items: items.map(toResult),
      total,
      page: query.page,
      limit: query.limit,
      unreadCount,
    };
  }

  // Critério da task: notificação de outro usuário responde 403. Só 404
  // quando o id realmente não existe.
  async markReadService(
    accountId: string,
    role: AccountRole,
    id: string,
  ): Promise<NotificationResult> {
    const outcome = await this.notifications.markRead(
      id,
      accountId,
      role,
      this.now(),
    );

    if (outcome.status === "not_found") {
      throw new AppError("Notificação não encontrada", 404);
    }

    if (outcome.status === "forbidden") {
      throw new AppError("Esta notificação não pertence a você", 403);
    }

    return toResult(outcome.notification);
  }
}
