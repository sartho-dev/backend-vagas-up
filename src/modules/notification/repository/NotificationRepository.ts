import { IsNull, Repository } from "typeorm";
import { AccountRole } from "../../auth/types/AccountRole";
import {
  INotificationRepository,
  ListNotificationsOptions,
  ListNotificationsResult,
  MarkNotificationReadOutcome,
} from "../interfaces/INotificationRepository";
import { Notification } from "../schema/Notification.schema";

export class NotificationRepository implements INotificationRepository {
  constructor(private repository: Repository<Notification>) {}

  async listForAccount(
    options: ListNotificationsOptions,
  ): Promise<ListNotificationsResult> {
    const where = {
      accountId: options.accountId,
      accountRole: options.accountRole,
      ...(options.unreadOnly ? { readAt: IsNull() } : {}),
    };

    const [items, total] = await this.repository.findAndCount({
      where,
      // Mais recentes primeiro; `id` desempata notificações criadas no
      // mesmo instante para a página não repetir nem pular linhas.
      order: { createdAt: "DESC", id: "DESC" },
      skip: (options.page - 1) * options.limit,
      take: options.limit,
    });

    const unreadCount = await this.repository.count({
      where: {
        accountId: options.accountId,
        accountRole: options.accountRole,
        readAt: IsNull(),
      },
    });

    return { items, total, unreadCount };
  }

  async markRead(
    id: string,
    accountId: string,
    accountRole: AccountRole,
    now: Date,
  ): Promise<MarkNotificationReadOutcome> {
    const notification = await this.repository.findOne({ where: { id } });

    if (!notification) return { status: "not_found" };

    if (
      notification.accountId !== accountId ||
      notification.accountRole !== accountRole
    ) {
      return { status: "forbidden" };
    }

    if (notification.readAt === null) {
      await this.repository.update({ id }, { readAt: now });
      notification.readAt = now;
    }

    return { status: "read", notification };
  }
}
