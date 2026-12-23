import dotenv from "dotenv";

dotenv.config({
  path: process.env.NODE_ENV === "test" ? ".env.test" : ".env",
});

export const config = {
  mode: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 3000,
  host: "0.0.0.0",

  cnpjLookup: {
    baseUrl: process.env.CNPJ_LOOKUP_BASE_URL ?? "",
    timeoutMs: Number(process.env.CNPJ_LOOKUP_TIMEOUT_MS ?? 5000),
  },

  // RN28: todas as datas de negócio (prazos de vaga, matrícula, consentimento)
  // são interpretadas nesse fuso e gravadas em UTC (`timestamptz`).
  timezone: process.env.APP_TIMEZONE || "America/Campo_Grande",

  // RNF01: piso de 12 aplicado pelo PasswordHasher (não confie só no env).
  bcryptCost: Number(process.env.BCRYPT_COST ?? 12),

  // Sessão (RN-A3): 30 min sem uso ou 8 h desde o login.
  sessionIdleMs: Number(process.env.SESSION_IDLE_MS ?? 1_800_000),
  sessionMaxAgeMs: Number(process.env.SESSION_MAX_AGE_MS ?? 28_800_000),

  // Tokens de uso único enviados por e-mail.
  //   RN-A6: link de recuperação vale 30 min (vale também para a troca de
  //          e-mail, que tem o mesmo risco de tomada de conta).
  //   RF22:  convite de responsável vale 72 h.
  recoveryTokenTtlMs: Number(process.env.RECOVERY_TOKEN_TTL_MS ?? 1_800_000),
  inviteTokenTtlMs: Number(process.env.INVITE_TOKEN_TTL_MS ?? 259_200_000),

  // RN-A4: 5 falhas seguidas no mesmo e-mail bloqueiam o login por 15 min.
  loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5),
  loginBlockMs: Number(process.env.LOGIN_BLOCK_MS ?? 900_000),
  touchThrottleMs: Number(process.env.TOUCH_THROTTLE_MS ?? 60_000),

  // Task 05: monta os links dos e-mails (reset, convite, confirmação).
  appBaseUrl: process.env.APP_BASE_URL || "http://localhost:5173",

  // Task 26 (RF42): endereço público DESTA API, de onde sai a página de
  // compartilhamento com Open Graph (`/compartilhar/vagas/:slug`).
  shareBaseUrl:
    process.env.SHARE_BASE_URL ||
    `http://localhost:${Number(process.env.PORT) || 3000}`,
  // Imagem padrão do cartão de prévia (og:image). Vazia, o cartão é só texto.
  ogImageUrl: process.env.OG_IMAGE_URL || "",

  db: {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 5432,
    username: process.env.DB_USERNAME || "postgres",
    password: process.env.DB_PASSWORD || "postgres",
    database: process.env.DB_DATABASE || "estagia_cg_dev",
  },

  mail: {
    host: process.env.SMTP_HOST || "smtp.mailtrap.io",
    port: Number(process.env.SMTP_PORT) || 2525,
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.EMAIL_FROM || "",
  },

  sentryDsn: process.env.SENTRY_DSN || "",

  // Acelerar vaga (pagamento por PIX no Abacate Pay, API v2). A chave decide
  // o ambiente: abc_dev_ é modo teste, abc_prod_ é dinheiro real. Sem chave,
  // acelerar fica indisponível (503). O segredo é o cadastrado no webhook.
  abacatePay: {
    apiKey: process.env.ABACATEPAY_API_KEY || "",
    webhookSecret: process.env.ABACATEPAY_WEBHOOK_SECRET || "",
    baseUrl: process.env.ABACATEPAY_BASE_URL || "https://api.abacatepay.com/v2",
  },

  // Task 22: intervalo da rotina diária dentro do processo da API. 0 desliga
  // (use o cron com `npm run jobs:daily`). Nos testes fica sempre desligada.
  dailyJobsIntervalMs:
    process.env.NODE_ENV === "test"
      ? 0
      : Number(process.env.DAILY_JOBS_INTERVAL_MS ?? 3_600_000),
};
