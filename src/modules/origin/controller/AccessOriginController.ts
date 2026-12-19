import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { AccessOriginService } from "../service/AccessOriginService";
import { accessOriginSummaryQuerySchema } from "../validators/AccessOriginValidator";

export class AccessOriginController {
  constructor(private origins: AccessOriginService) {}

  summaryController = asyncHandler(async (req: Request, res: Response) => {
    const query = accessOriginSummaryQuerySchema.parse(req.query);
    const data = await this.origins.summaryService(query);
    res.status(200).json({ status: "success", data } satisfies ApiResponse);
  });
}
