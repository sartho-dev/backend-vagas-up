import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { InfoService } from "../service/InfoService";
import { AdvertisePageResult, SafetyCenterResult } from "../types/InfoTypes";

export class InfoController {
  constructor(private info: InfoService) {}

  safetyCenterController = asyncHandler(
    async (_req: Request, res: Response) => {
      const response: ApiResponse<SafetyCenterResult> = {
        status: "success",
        data: this.info.safetyCenterService(),
      };
      res.status(200).json(response);
    },
  );

  advertiseController = asyncHandler(async (_req: Request, res: Response) => {
    const response: ApiResponse<AdvertisePageResult> = {
      status: "success",
      data: await this.info.advertisePageService(),
    };
    res.status(200).json(response);
  });
}
