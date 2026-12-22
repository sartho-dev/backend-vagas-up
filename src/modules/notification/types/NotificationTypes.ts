import { NotificationType } from "./NotificationEnums";

// RF35: o que o sino mostra. `accountId`/`accountRole` não saem na resposta
// — o dono já é a sessão, e expor o id interno não ajuda a tela.
export type NotificationResult = {
  id: string;
  type: NotificationType;
  text: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
};

export type NotificationListResult = {
  items: NotificationResult[];
  total: number;
  page: number;
  limit: number;
  unreadCount: number;
};
