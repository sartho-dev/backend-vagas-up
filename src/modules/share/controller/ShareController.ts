import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { vacancySlugParamSchema } from "../../vacancy/validators/VacancyValidator";
import { ShareService } from "../service/ShareService";

const artParamsSchema = z.object({ id: z.uuid("Vaga inválida") });
const artQuerySchema = z
  .object({
    format: z.enum(["post", "story"], { error: "Formato inválido: use post ou story" }).default("post"),
  })
  .strict();

export class ShareController {
  constructor(private share: ShareService) {}

  // Página que os crawlers leem. Não conta visita (RF43): quem bate aqui
  // primeiro é robô de prévia; a visita da pessoa é contada na página da
  // vaga, para onde o redirecionamento leva com o mesmo `?origem=`.
  sharePageController = asyncHandler(async (req: Request, res: Response) => {
    const parsed = vacancySlugParamSchema.safeParse(req.params);
    const { status, html } = await this.share.sharePageService(
      parsed.success ? parsed.data.slug : "",
      req.query.origem,
    );
    res.status(parsed.success ? status : 404).type("html").send(html);
  });

  artController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = artParamsSchema.parse(req.params);
    const { format } = artQuerySchema.parse(req.query);
    const svg = await this.share.artService(id, format);
    res
      .status(200)
      .type("image/svg+xml")
      .setHeader(
        "Content-Disposition",
        `inline; filename="vaga-${id}-${format}.svg"`,
      )
      .send(svg);
  });
}
