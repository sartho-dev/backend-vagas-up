import { createHmac, timingSafeEqual } from "crypto";

// Chave pública do Abacate Pay para a assinatura dos webhooks. É a mesma para
// todas as contas e está publicada na documentação
// (https://docs.abacatepay.com/pages/notificacoes/seguranca). Não é segredo
// nosso: o segredo é o ABACATEPAY_WEBHOOK_SECRET.
const ABACATEPAY_PUBLIC_KEY =
  "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function abacatePaySignature(rawBody: Buffer): string {
  return createHmac("sha256", ABACATEPAY_PUBLIC_KEY).update(rawBody).digest("base64");
}

// Duas provas, como a documentação pede: o segredo que nós cadastramos no
// webhook (cabeçalho X-Webhook-Secret ou ?webhookSecret=) e a assinatura
// HMAC-SHA256 do corpo CRU (X-Webhook-Signature).
export function verifyAbacatePayWebhook(input: {
  rawBody: Buffer | undefined;
  secretHeader: string | undefined;
  secretQuery: string | undefined;
  signatureHeader: string | undefined;
  expectedSecret: string;
}): boolean {
  const secret = input.secretHeader ?? input.secretQuery;
  if (!input.rawBody || !secret || !input.signatureHeader) return false;
  if (!sameText(secret, input.expectedSecret)) return false;
  return sameText(input.signatureHeader, abacatePaySignature(input.rawBody));
}
