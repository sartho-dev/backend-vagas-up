import { EntityManager } from "typeorm";
import { TransitionApplicationActor } from "../interfaces/IApplicationRepository";
import { Application } from "../schema/Application.schema";
import { ApplicationHistory } from "../schema/ApplicationHistory.schema";
import { ApplicationSituation, canTransition } from "../types/ApplicationEnums";

export type TransitionWriteData = {
  nextSituation: ApplicationSituation;
  note?: string | null;
  actor: TransitionApplicationActor | null;
  now: Date;
};

// RNF07 / RN-C6: único ponto que aplica uma transição de candidatura e grava
// o histórico na SAME transação. Extraído de `ApplicationRepository.transition`
// para o encerramento de vaga (RN-VG2 / RN-VG7) cancelar candidaturas em
// andamento sem duplicar a máquina de estados nem o registro de auditoria.
export async function writeApplicationTransition(
  tm: EntityManager,
  current: Application,
  data: TransitionWriteData,
): Promise<"updated" | "invalid_transition"> {
  if (!canTransition(current.situation, data.nextSituation)) {
    return "invalid_transition";
  }

  await tm.update(
    Application,
    { id: current.id },
    {
      situation: data.nextSituation,
      ...(data.note !== undefined ? { note: data.note } : {}),
    },
  );

  await tm.insert(ApplicationHistory, {
    applicationId: current.id,
    previousSituation: current.situation,
    newSituation: data.nextSituation,
    changedBy: data.actor?.accountId ?? null,
    changedByRole: data.actor?.role ?? null,
    note: data.note ?? null,
    changedAt: data.now,
  });

  return "updated";
}
