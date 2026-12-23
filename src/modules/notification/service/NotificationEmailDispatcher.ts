import { DataSource, In } from "typeorm";
import { AccountRole } from "../../auth/types/AccountRole";
import { Responsible } from "../../advertiser/schema/Responsible.schema";
import { Student } from "../../student/schema/Student.schema";
import { IEmailSender } from "../../../shared/services/EmailSender";
import { Notification } from "../schema/Notification.schema";
import { NotificationType } from "../types/NotificationEnums";

const SUBJECTS: Record<NotificationType, string> = {
  [NotificationType.APPLICATION_STATUS]: "Atualização da sua candidatura",
  [NotificationType.NEW_APPLICATION]: "Nova candidatura recebida",
  [NotificationType.ADVERTISER_CONTACT]:
    "Mensagem de interesse de um anunciante",
  [NotificationType.VERIFICATION_RESULT]:
    "Resultado da verificação do anunciante",
  [NotificationType.REPORT_RESULT]: "Resultado de denúncia de vaga",
  [NotificationType.VACANCY_EXPIRING]: "Sua vaga será encerrada em breve",
  [NotificationType.VACANCY_BOOSTED]: "Sua vaga está em destaque",
};

// RF35: o e-mail é o segundo canal da MESMA notificação. Ele sai depois do
// commit (os repositórios só devolvem os ids quando a transação confirmou),
// e cada envio é isolado: uma falha de SMTP não relança, não desfaz a ação
// e não impede os outros destinatários de receberem.
export class NotificationEmailDispatcher {
  constructor(
    private dataSource: DataSource,
    private mailer: IEmailSender,
  ) {}

  async dispatch(notificationIds: string[]): Promise<void> {
    if (notificationIds.length === 0) return;

    const notifications = await this.dataSource
      .getRepository(Notification)
      .findBy({ id: In(notificationIds) });

    for (const notification of notifications) {
      try {
        const email = await this.emailOf(notification);

        if (!email) continue;

        const body =
          notification.text +
          (notification.link
            ? `\n\nAcesse: ${notification.link}`
            : "");

        await this.mailer.send({
          to: email,
          subject: SUBJECTS[notification.type],
          body,
        });
      } catch {
        // Falha de e-mail não desfaz a notificação nem a ação que a gerou.
      }
    }
  }

  private async emailOf(notification: Notification): Promise<string | null> {
    if (notification.accountRole === AccountRole.STUDENT) {
      const student = await this.dataSource.getRepository(Student).findOne({
        where: { id: notification.accountId, active: true },
        select: { email: true },
      });
      return student?.email ?? null;
    }

    if (notification.accountRole === AccountRole.RESPONSIBLE) {
      const responsible = await this.dataSource
        .getRepository(Responsible)
        .findOne({
          where: { id: notification.accountId, active: true },
          select: { email: true },
        });
      return responsible?.email ?? null;
    }

    // Administrador não recebe notificação do sino nesta task.
    return null;
  }
}
