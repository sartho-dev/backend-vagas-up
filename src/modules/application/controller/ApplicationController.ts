import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { getAuth } from "../../auth/types/AccountRole";
import { ApplicationService } from "../service/ApplicationService";
import {
  AdvertiserApplicationResult,
  ApplicationResult,
} from "../types/ApplicationTypes";
import {
  advertiserApplicationParamsSchema,
  advertiserVacancyApplicationsParamsSchema,
  applicationIdParamSchema,
  createApplicationSchema,
  updateApplicationSituationSchema,
} from "../validators/ApplicationValidator";

export class ApplicationController {
  constructor(private applications: ApplicationService) {}

  // RF15: o candidato vem da sessão, a vaga do corpo.
  applyController = asyncHandler(async (req: Request, res: Response) => {
    const input = createApplicationSchema.parse(req.body);
    const { accountId: studentId } = getAuth(res);

    const data = await this.applications.applyService(studentId, input);

    const response: ApiResponse<ApplicationResult> = {
      status: "success",
      data,
    };
    res.status(201).json(response);
  });

  // RF17
  listOwnController = asyncHandler(
    async (_req: Request, res: Response) => {
      const { accountId: studentId } = getAuth(res);

      const data = await this.applications.listOwnService(studentId);

      const response: ApiResponse<ApplicationResult[]> = {
        status: "success",
        data,
      };
      res.status(200).json(response);
    },
  );

  getOwnController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = applicationIdParamSchema.parse(req.params);
    const { accountId: studentId } = getAuth(res);

    const data = await this.applications.getOwnService(studentId, id);

    const response: ApiResponse<ApplicationResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });

  // RF16
  cancelController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = applicationIdParamSchema.parse(req.params);
    const { accountId: studentId } = getAuth(res);

    const data = await this.applications.cancelOwnService(studentId, id);

    const response: ApiResponse<ApplicationResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });

  // RF26: candidaturas de uma vaga do responsável autenticado.
  listByVacancyController = asyncHandler(
    async (req: Request, res: Response) => {
      const { id: vacancyId } = advertiserVacancyApplicationsParamsSchema.parse(
        req.params,
      );
      const { accountId: responsibleId } = getAuth(res);

      const data = await this.applications.listByVacancyService(
        responsibleId,
        vacancyId,
      );

      const response: ApiResponse<AdvertiserApplicationResult[]> = {
        status: "success",
        data,
      };
      res.status(200).json(response);
    },
  );

  // RF26 / RN-C6
  updateSituationController = asyncHandler(
    async (req: Request, res: Response) => {
      const { id: vacancyId, applicationId } =
        advertiserApplicationParamsSchema.parse(req.params);
      const input = updateApplicationSituationSchema.parse(req.body);
      const { accountId: responsibleId } = getAuth(res);

      const data =
        await this.applications.updateSituationByAdvertiserService(
          responsibleId,
          vacancyId,
          applicationId,
          input,
        );

      const response: ApiResponse<AdvertiserApplicationResult> = {
        status: "success",
        data,
      };
      res.status(200).json(response);
    },
  );
}
