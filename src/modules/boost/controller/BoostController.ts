import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { getAuth } from "../../auth/types/AccountRole";
import { verifyAbacatePayWebhook } from "../gateway/abacatePayWebhook";
import { BoostService } from "../service/BoostService";
import { requestBoostSchema } from "../validators/BoostValidator";

const vacancyIdParam = z.object({ id: z.uuid("Vaga inválida") });

// O corpo do webhook é validado só no que usamos: a documentação avisa que
// campos novos podem aparecer a qualquer momento.
const webhookEvent = z.object({
  id: z.string(),
  event: z.string(),
  data: z
    .object({ transparent: z.object({ id: z.string(), status: z.string() }).passthrough().optional() })
    .passthrough(),
}).passthrough();

export class BoostController {
  constructor(
    private boosts: BoostService,
    private webhookSecret: string,
  ) {}

  statusController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = vacancyIdParam.parse(req.params);
    const data = await this.boosts.statusService(getAuth(res).accountId, id);
    res.status(200).json({ status: "success", data } satisfies ApiResponse);
  });

  requestController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = vacancyIdParam.parse(req.params);
    const { days } = requestBoostSchema.parse(req.body);
    const data = await this.boosts.requestService(getAuth(res).accountId, id, days);
    res.status(201).json({ status: "success", data } satisfies ApiResponse);
  });

  // POST /api/v1/webhooks/abacatepay. Sem segredo configurado, 503: melhor o
  // Abacate Pay tentar de novo depois do que aceitarmos evento sem conferir.
  webhookController = asyncHandler(async (req: Request, res: Response) => {
    if (!this.webhookSecret) {
      res.status(503).json({ status: "error", message: "Webhook não configurado" });
      return;
    }
    const ok = verifyAbacatePayWebhook({
      rawBody: (req as Request & { rawBody?: Buffer }).rawBody,
      secretHeader: req.get("x-webhook-secret") ?? undefined,
      secretQuery: typeof req.query.webhookSecret === "string" ? req.query.webhookSecret : undefined,
      signatureHeader: req.get("x-webhook-signature") ?? undefined,
      expectedSecret: this.webhookSecret,
    });
    if (!ok) {
      res.status(401).json({ status: "error", message: "Assinatura inválida" });
      return;
    }

    const parsed = webhookEvent.safeParse(req.body);
    // Evento que não entendemos não é erro deles: 200, para não reenviarem.
    if (parsed.success && parsed.data.event === "transparent.completed" && parsed.data.data.transparent?.status === "PAID") {
      await this.boosts.paidChargeService(parsed.data.data.transparent.id);
    }
    res.status(200).json({ status: "success" });
  });
}
