import { ApplicationSituation } from "../application/types/ApplicationEnums";
import { ReportDecision } from "../report/types/ReportEnums";

// Textos em português do usuário final. Ficam num só lugar porque são
// gravados na notificação e reaproveitados no corpo do e-mail — mudar a
// redação não pode exigir caçar strings em repositórios diferentes.
const APPLICATION_SITUATION_LABELS: Record<ApplicationSituation, string> = {
  [ApplicationSituation.UNDER_REVIEW]: "Em análise",
  [ApplicationSituation.INTERVIEW]: "Entrevista",
  [ApplicationSituation.APPROVED]: "Aprovada",
  [ApplicationSituation.REJECTED]: "Rejeitada",
  [ApplicationSituation.CANCELLED]: "Cancelada",
};

export function applicationStatusText(
  vacancyTitle: string,
  situation: ApplicationSituation,
): string {
  return `Sua candidatura para a vaga "${vacancyTitle}" mudou para "${
    APPLICATION_SITUATION_LABELS[situation]
  }".`;
}

export function vacancyClosedApplicationText(vacancyTitle: string): string {
  return `A vaga "${vacancyTitle}" foi encerrada e sua candidatura foi cancelada.`;
}

export function newApplicationText(
  candidateName: string,
  vacancyTitle: string,
): string {
  return `O candidato ${candidateName} se candidatou à vaga "${vacancyTitle}".`;
}

export function advertiserContactText(
  advertiserName: string,
  message: string,
): string {
  return (
    `${advertiserName} tem interesse no seu perfil no Estagia CG.\n\n` +
    `Mensagem:\n${message}`
  );
}

export function verificationResultText(
  advertiserName: string,
  decision: "verify" | "reject",
  reason: string | null,
): string {
  if (decision === "verify") {
    return `A verificação do anunciante "${advertiserName}" foi aprovada.`;
  }

  return (
    `A verificação do anunciante "${advertiserName}" foi recusada.` +
    (reason ? ` Motivo: ${reason}` : "")
  );
}

// O anunciante NUNCA recebe a identidade do denunciante — por isso a versão
// dele não cita quem denunciou.
export function reportResultForReporterText(
  vacancyTitle: string,
  decision: ReportDecision,
): string {
  const label =
    decision === ReportDecision.UPHELD ? "procedente" : "improcedente";
  return `O resultado da denúncia que você fez contra a vaga "${vacancyTitle}" foi ${label}.`;
}

export function reportResultForAdvertiserText(vacancyTitle: string): string {
  return `A denúncia contra a vaga "${vacancyTitle}" foi julgada procedente e a vaga foi encerrada.`;
}

export function applicationLink(applicationId: string): string {
  return `/candidaturas/${applicationId}`;
}

export function vacancyApplicationsLink(vacancyId: string): string {
  return `/vagas/${vacancyId}/candidaturas`;
}

export function contactLink(): string {
  return "/contatos";
}

export function verificationLink(): string {
  return "/anunciante/verificacao";
}

export function vacancyLink(vacancyId: string): string {
  return `/vagas/${vacancyId}`;
}

// RN-VG2: aviso de encerramento automático. A data vai no fuso de negócio,
// que é o que o anunciante enxerga no painel.
export function vacancyExpiringText(
  vacancyTitle: string,
  daysLeft: 7 | 1,
  expiresAt: Date,
  timeZone: string,
): string {
  const when = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(expiresAt);
  const prazo = daysLeft === 1 ? "amanhã" : "em 7 dias";

  return (
    `A vaga "${vacancyTitle}" será encerrada automaticamente ${prazo} ` +
    `(${when}). Conclua o processo seletivo até lá; não há renovação.`
  );
}
