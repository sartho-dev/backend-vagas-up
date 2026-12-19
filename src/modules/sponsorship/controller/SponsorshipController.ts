import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { getAuth } from "../../auth/types/AccountRole";
import { SponsorshipService } from "../service/SponsorshipService";
import {
  createSponsorshipSchema,
  listSponsorshipsQuerySchema,
  publicSponsorshipsQuerySchema,
  sponsorshipIdParamSchema,
  updateSponsorshipSchema,
} from "../validators/SponsorshipValidator";

export class SponsorshipController {
  constructor(private sponsorships: SponsorshipService) {}

  createController = asyncHandler(async (req: Request, res: Response) => {
    const input = createSponsorshipSchema.parse(req.body);
    const { accountId } = getAuth(res);
    const data = await this.sponsorships.createService(accountId, input);
    res.status(201).json({ status: "success", data } satisfies ApiResponse);
  });

  listController = asyncHandler(async (req: Request, res: Response) => {
    const query = listSponsorshipsQuerySchema.parse(req.query);
    const data = await this.sponsorships.listService(query);
    res.status(200).json({ status: "success", data } satisfies ApiResponse);
  });

  getController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = sponsorshipIdParamSchema.parse(req.params);
    const data = await this.sponsorships.getService(id);
    res.status(200).json({ status: "success", data } satisfies ApiResponse);
  });

  updateController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = sponsorshipIdParamSchema.parse(req.params);
    const input = updateSponsorshipSchema.parse(req.body);
    const { accountId } = getAuth(res);
    const data = await this.sponsorships.updateService(accountId, id, input);
    res.status(200).json({ status: "success", data } satisfies ApiResponse);
  });

  removeController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = sponsorshipIdParamSchema.parse(req.params);
    await this.sponsorships.removeService(id);
    res.status(204).send();
  });

  publicListController = asyncHandler(async (req: Request, res: Response) => {
    const query = publicSponsorshipsQuerySchema.parse(req.query);
    const data = await this.sponsorships.listPublicService(query);
    res.status(200).json({ status: "success", data } satisfies ApiResponse);
  });
}
