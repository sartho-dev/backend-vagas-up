// RF15–RF17 / RN-C6: situações da candidatura, na ordem em que o processo
// seletivo anda. Os valores seguem o português do SRS (como `VacancySituation`
// e `AdvertiserVerification`), porque aparecem no corpo das respostas.
export enum ApplicationSituation {
  UNDER_REVIEW = "em_analise",
  INTERVIEW = "entrevista",
  APPROVED = "aprovada",
  REJECTED = "rejeitada",
  CANCELLED = "cancelada",
}

// RN-C6: aprovada, rejeitada e cancelada são FINAIS — não reabrem.
export const FINAL_APPLICATION_SITUATIONS: ApplicationSituation[] = [
  ApplicationSituation.APPROVED,
  ApplicationSituation.REJECTED,
  ApplicationSituation.CANCELLED,
];

// RN-C6, literal: Em análise → Entrevista → Aprovada; de Em análise ou
// Entrevista → Rejeitada ou Cancelada. Não existe atalho de Em análise direto
// para Aprovada: a entrevista é etapa obrigatória.
//
// Quem pode disparar cada destino é conferido no service (só o candidato
// cancela; o anunciante faz as demais; o sistema cancela automaticamente na
// task 22). O mapa aqui é só a máquina de estados.
export const APPLICATION_TRANSITIONS: Record<
  ApplicationSituation,
  ApplicationSituation[]
> = {
  [ApplicationSituation.UNDER_REVIEW]: [
    ApplicationSituation.INTERVIEW,
    ApplicationSituation.REJECTED,
    ApplicationSituation.CANCELLED,
  ],
  [ApplicationSituation.INTERVIEW]: [
    ApplicationSituation.APPROVED,
    ApplicationSituation.REJECTED,
    ApplicationSituation.CANCELLED,
  ],
  [ApplicationSituation.APPROVED]: [],
  [ApplicationSituation.REJECTED]: [],
  [ApplicationSituation.CANCELLED]: [],
};

export function canTransition(
  from: ApplicationSituation,
  to: ApplicationSituation,
): boolean {
  return APPLICATION_TRANSITIONS[from].includes(to);
}
