// Porta do gateway de PIX. O módulo de destaque não sabe que é o Abacate Pay:
// os testes usam uma implementação falsa, e trocar de provedor é trocar esta
// peça.
export type PixChargeInput = {
  amountCents: number;
  description: string;
  // Nosso id do pedido (o id do destaque). O Abacate Pay devolve a mesma
  // cobrança pendente se o mesmo id for enviado de novo.
  externalId: string;
  expiresInSeconds: number;
  metadata: Record<string, string>;
};

export type PixCharge = {
  chargeId: string;
  // "Copia e cola".
  brCode: string;
  // QR Code em PNG, como data URI.
  qrCodeBase64: string;
  expiresAt: Date;
};

export type PixChargeStatus = "pending" | "paid" | "expired" | "other";

export interface IPixGateway {
  // false quando não há chave configurada: a rota responde 503 em vez de
  // tentar cobrar e falhar no meio.
  readonly available: boolean;
  createCharge(input: PixChargeInput): Promise<PixCharge>;
  checkCharge(chargeId: string): Promise<PixChargeStatus>;
}

export class PixGatewayError extends Error {}

// Sem ABACATEPAY_API_KEY: a API sobe, e acelerar vaga fica indisponível.
export class UnavailablePixGateway implements IPixGateway {
  readonly available = false;
  async createCharge(): Promise<PixCharge> {
    throw new PixGatewayError("Pagamento não configurado");
  }
  async checkCharge(): Promise<PixChargeStatus> {
    throw new PixGatewayError("Pagamento não configurado");
  }
}
