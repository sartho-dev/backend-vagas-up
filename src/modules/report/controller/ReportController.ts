import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { getAuth } from "../../auth/types/AccountRole";
import { ReportService } from "../service/ReportService";
import {
  JudgeReportsResult,
  ReportQueueResult,
  ReportResult,
} from "../types/ReportTypes";
import {
  createReportSchema,
  judgeReportsSchema,
  reportQueueQuerySchema,
  reportVacancyIdParamSchema,
} from "../validators/ReportValidator";

// RF31: rotas de denúncia. A criação vale para candidato ou responsável; a
// fila e o julgamento são do administrador.
export class ReportController {
  constructor(private reports: ReportService) {}

  createController = asyncHandler(async (req: Request, res: Response) => {
    const input = createReportSchema.parse(req.body);
    const { accountId, role } = getAuth(res);

    const data = await this.reports.createService(accountId, role, input);

    const response: ApiResponse<ReportResult> = { status: "success", data };
    res.status(201).json(response);
  });

  queueController = asyncHandler(async (req: Request, res: Response) => {
    const query = reportQueueQuerySchema.parse(req.query);

    const data = await this.reports.listQueueService(query);

    const response: ApiResponse<ReportQueueResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });

  judgeController = asyncHandler(async (req: Request, res: Response) => {
    const { vacancyId } = reportVacancyIdParamSchema.parse(req.params);
    const input = judgeReportsSchema.parse(req.body);
    const { accountId } = getAuth(res);

    const data = await this.reports.judgeService(accountId, vacancyId, input);

    const response: ApiResponse<JudgeReportsResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });
}
