import { EntityManager, In } from "typeorm";
import { Application } from "../../application/schema/Application.schema";
import { ApplicationSituation } from "../../application/types/ApplicationEnums";
import { writeApplicationTransition } from "../../application/repository/ApplicationTransitions";
import { AccountRole } from "../../auth/types/AccountRole";
import {
  applicationLink,
  vacancyClosedApplicationText,
} from "../../notification/NotificationMessages";
import {
  CreateNotificationData,
  createNotifications,
} from "../../notification/repository/createNotifications";
import { NotificationType } from "../../notification/types/NotificationEnums";
import { Vacancy } from "../schema/Vacancy.schema";
import { VacancySituation } from "../types/VacancyEnums";

// RN-C6 / RN-VG2: ao encerrar a vaga (pelo anunciante ou por denúncia
// procedente), as candidaturas ainda em andamento passam a `cancelada` com
// histórico de autor vazio = sistema. As finais permanecem intactas.
export const IN_PROGRESS_APPLICATION_SITUATIONS = [
  ApplicationSituation.UNDER_REVIEW,
  ApplicationSituation.INTERVIEW,
];

// Chamado DENTRO de uma transação que já travou a vaga. Mantém a mesma
// ordem de locks das demais operações (vaga → candidaturas, por id ASC).
export async function closeVacancyWithApplications(
  tm: EntityManager,
  vacancy: Vacancy,
  now: Date,
): Promise<string[]> {
  await tm.update(
    Vacancy,
    { id: vacancy.id },
    {
      situation: VacancySituation.CLOSED,
      closedAt: vacancy.closedAt ?? now,
      updatedAt: now,
    },
  );

  const applications = await tm.find(Application, {
    where: {
      vacancyId: vacancy.id,
      situation: In(IN_PROGRESS_APPLICATION_SITUATIONS),
    },
    order: { id: "ASC" },
    lock: { mode: "pessimistic_write" },
  });

  const notifications: CreateNotificationData[] = [];

  for (const application of applications) {
    const outcome = await writeApplicationTransition(tm, application, {
      nextSituation: ApplicationSituation.CANCELLED,
      actor: null,
      now,
    });

    // A máquina de estados atual permite cancelar de em_analise e
    // entrevista; se uma situação em andamento futura não permitir, falhar
    // alto é melhor que deixar candidatura presa a uma vaga encerrada.
    if (outcome !== "updated") {
      throw new Error(
        `Transição inválida ao cancelar candidatura ${application.id} no encerramento da vaga ${vacancy.id}`,
      );
    }

    // RF35: o cancelamento automático é mudança de situação — o candidato
    // recebe a mesma notificação de uma mudança feita pelo anunciante.
    notifications.push({
      accountId: application.studentId,
      accountRole: AccountRole.STUDENT,
      type: NotificationType.APPLICATION_STATUS,
      text: vacancyClosedApplicationText(vacancy.title),
      link: applicationLink(application.id),
    });
  }

  const saved = await createNotifications(tm, notifications, now);

  return saved.map((notification) => notification.id);
}

// Situações em que a vaga está "no ar" (ou fora dele só até o julgamento de
// denúncia) e por isso ainda pode ser encerrada pela rotina ou pela
// desativação do anunciante.
export const LIVE_VACANCY_SITUATIONS = [
  VacancySituation.OPEN,
  VacancySituation.SUSPENDED,
];

// RN-VG7: anunciante desativado tem as vagas no ar encerradas, com as
// candidaturas em andamento canceladas e os candidatos avisados. Chamado
// dentro da transação da desativação. As vagas são travadas em ordem de id,
// e cada uma segue a ordem vaga → candidaturas de closeVacancyWithApplications.
export async function closeAdvertiserLiveVacancies(
  tm: EntityManager,
  advertiserId: string,
  now: Date,
): Promise<string[]> {
  const vacancies = await tm.find(Vacancy, {
    where: {
      advertiserId,
      situation: In(LIVE_VACANCY_SITUATIONS),
    },
    order: { id: "ASC" },
    lock: { mode: "pessimistic_write" },
  });

  const notificationIds: string[] = [];

  for (const vacancy of vacancies) {
    notificationIds.push(
      ...(await closeVacancyWithApplications(tm, vacancy, now)),
    );
  }

  return notificationIds;
}
