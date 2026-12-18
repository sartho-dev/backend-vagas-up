import { EntityManager, In } from "typeorm";
import { Application } from "../../application/schema/Application.schema";
import { ApplicationSituation } from "../../application/types/ApplicationEnums";
import { writeApplicationTransition } from "../../application/repository/ApplicationTransitions";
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
): Promise<void> {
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
  }

  // TASK 21/22: a notificação no site / e-mail aos candidatos avisados do
  // encerramento e do cancelamento automático entra NESTA transação, como
  // ponto marcado (mesmo padrão da task 18). O e-mail sai depois do commit.
}
