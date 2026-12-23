import {
  IPixGateway,
  PixCharge,
  PixChargeInput,
  PixChargeStatus,
  PixGatewayError,
} from "@/modules/boost/gateway/PixGateway";

// Gateway de PIX em memória: grava o que seria enviado ao Abacate Pay e
// devolve um QR Code de mentira. `pay` marca a cobrança como paga, para a
// consulta de status; `failNext` simula o Abacate Pay fora do ar.
export class TestPixGateway implements IPixGateway {
  available = true;
  readonly created: PixChargeInput[] = [];
  private status = new Map<string, PixChargeStatus>();
  failNext = false;
  private seq = 0;

  async createCharge(input: PixChargeInput): Promise<PixCharge> {
    if (this.failNext) {
      this.failNext = false;
      throw new PixGatewayError("falha simulada");
    }
    this.created.push(input);
    this.seq += 1;
    const chargeId = `pix_char_test_${this.seq}_${Date.now()}`;
    this.status.set(chargeId, "pending");
    return {
      chargeId,
      brCode: `00020101021226-copia-e-cola-${this.seq}`,
      qrCodeBase64: "data:image/png;base64,iVBORw0KGgo=",
      expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000),
    };
  }

  async checkCharge(chargeId: string): Promise<PixChargeStatus> {
    return this.status.get(chargeId) ?? "other";
  }

  pay(chargeId: string) {
    this.status.set(chargeId, "paid");
  }

  reset() {
    this.created.length = 0;
    this.status.clear();
    this.failNext = false;
    this.available = true;
  }
}
