import {
  IEmailSender,
  OutgoingEmail,
} from "@/shared/services/EmailSender";

export type SentEmail = OutgoingEmail;

// Guarda em memória em vez de enviar. Os testes leem `sent` para conferir
// destinatário e corpo — é assim que o link de recuperação é capturado sem
// precisar de caixa de e-mail.
export class TestEmailSender implements IEmailSender {
  readonly sent: SentEmail[] = [];

  // Liga a falha para o PRÓXIMO envio: prova que erro de e-mail não desfaz a
  // ação persistida (contato da task 18, base da RN de notificações da 21).
  failNext = false;

  // Opcional: roda ANTES de registrar o envio. Os testes usam para conferir
  // o estado do banco no instante em que o e-mail sai (ex.: o contato já foi
  // commitado quando o envio começa).
  onSend?: (email: OutgoingEmail) => void | Promise<void>;

  async send(email: OutgoingEmail): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("Falha simulada no envio de e-mail");
    }

    if (this.onSend) {
      await this.onSend(email);
    }

    this.sent.push(email);
  }

  get last(): SentEmail | undefined {
    return this.sent[this.sent.length - 1];
  }

  reset(): void {
    this.sent.length = 0;
    this.failNext = false;
    this.onSend = undefined;
  }
}
