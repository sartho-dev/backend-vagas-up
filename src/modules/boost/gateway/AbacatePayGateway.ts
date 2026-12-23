import {
  IPixGateway,
  PixCharge,
  PixChargeInput,
  PixChargeStatus,
  PixGatewayError,
} from "./PixGateway";

type Envelope<T> = { data: T | null; success: boolean; error: string | null };

type TransparentDto = {
  id: string;
  status: string;
  brCode?: string;
  brCodeBase64?: string;
  expiresAt: string;
};

// Abacate Pay, API v2 (https://docs.abacatepay.com). PIX "transparente": a
// cobrança é criada aqui e o QR Code é mostrado no nosso site.
// A chave decide o ambiente: abc_dev_ é modo teste, abc_prod_ é dinheiro real.
export class AbacatePayGateway implements IPixGateway {
  readonly available = true;

  constructor(
    private apiKey: string,
    private baseUrl = "https://api.abacatepay.com/v2",
    private timeoutMs = 10_000,
  ) {}

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new PixGatewayError("Abacate Pay fora do ar ou sem resposta");
    }

    const envelope = (await response.json().catch(() => null)) as Envelope<T> | null;
    if (!response.ok || !envelope?.success || envelope.data === null) {
      // A mensagem do provedor vai para o log, nunca para o usuário: pode
      // falar de chave, permissão ou IP.
      console.error(`[abacatepay] ${method} ${path} -> ${response.status}: ${envelope?.error ?? "sem corpo"}`);
      throw new PixGatewayError("Abacate Pay recusou a operação");
    }
    return envelope.data;
  }

  async createCharge(input: PixChargeInput): Promise<PixCharge> {
    const data = await this.call<TransparentDto>("POST", "/transparents/create", {
      method: "PIX",
      data: {
        amount: input.amountCents,
        description: input.description.slice(0, 140),
        expiresIn: input.expiresInSeconds,
        externalId: input.externalId,
        metadata: input.metadata,
      },
    });

    if (!data.brCode || !data.brCodeBase64) {
      throw new PixGatewayError("Abacate Pay não devolveu o QR Code");
    }

    return {
      chargeId: data.id,
      brCode: data.brCode,
      qrCodeBase64: data.brCodeBase64,
      expiresAt: new Date(data.expiresAt),
    };
  }

  async checkCharge(chargeId: string): Promise<PixChargeStatus> {
    const data = await this.call<Pick<TransparentDto, "status">>(
      "GET",
      `/transparents/check?id=${encodeURIComponent(chargeId)}`,
    );
    if (data.status === "PAID") return "paid";
    if (data.status === "PENDING") return "pending";
    if (data.status === "EXPIRED") return "expired";
    return "other";
  }
}
