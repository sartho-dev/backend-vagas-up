import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { getAuth } from "../../auth/types/AccountRole";
import { TalentService } from "../service/TalentService";
import {
  ContactResult,
  TalentSearchResult,
} from "../types/TalentTypes";
import { CandidateForAdvertiserResult } from "../../student/types/CandidateForAdvertiserTypes";
import {
  createContactSchema,
  searchTalentQuerySchema,
  talentCandidateIdParamSchema,
} from "../validators/TalentValidator";

export class TalentController {
  constructor(private talent: TalentService) {}

  // RF27 / RN-V5: busca no banco de talentos.
  searchController = asyncHandler(async (req: Request, res: Response) => {
    const query = searchTalentQuerySchema.parse(req.query);
    const { accountId: responsibleId } = getAuth(res);

    const data = await this.talent.searchService(responsibleId, query);

    const response: ApiResponse<TalentSearchResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });

  // RF27 / RN-C8: perfil de um candidato visível.
  getCandidateController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = talentCandidateIdParamSchema.parse(req.params);
    const { accountId: responsibleId } = getAuth(res);

    const data = await this.talent.getCandidateService(responsibleId, id);

    const response: ApiResponse<CandidateForAdvertiserResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });

  // RF27: enviar mensagem de interesse ao candidato.
  createContactController = asyncHandler(
    async (req: Request, res: Response) => {
      const { id } = talentCandidateIdParamSchema.parse(req.params);
      const input = createContactSchema.parse(req.body);
      const { accountId: responsibleId } = getAuth(res);

      const data = await this.talent.createContactService(
        responsibleId,
        id,
        input,
      );

      const response: ApiResponse<ContactResult> = {
        status: "success",
        data,
      };
      res.status(201).json(response);
    },
  );
}
