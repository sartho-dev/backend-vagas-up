// RF35: os cinco eventos que geram notificação no site (sino) e e-mail.
// O valor é o que fica gravado em `notifications.type`; o texto e o link
// são montados no momento do evento, porque já não há como reconstruir o
// contexto depois (a vaga pode mudar, a candidatura pode ser anonimizada).
export enum NotificationType {
  APPLICATION_STATUS = "application_status",
  NEW_APPLICATION = "new_application",
  ADVERTISER_CONTACT = "advertiser_contact",
  VERIFICATION_RESULT = "verification_result",
  REPORT_RESULT = "report_result",
  // RN-VG2 (task 22): aviso ao anunciante 7 dias e 1 dia antes do
  // encerramento automático da vaga.
  VACANCY_EXPIRING = "vacancy_expiring",
  // Pagamento confirmado: a vaga entrou em destaque.
  VACANCY_BOOSTED = "vacancy_boosted",
}
