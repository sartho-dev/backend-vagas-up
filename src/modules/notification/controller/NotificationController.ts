import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { getAuth } from "../../auth/types/AccountRole";
import { NotificationService } from "../service/NotificationService";
import {
  NotificationListResult,
  NotificationResult,
} from "../types/NotificationTypes";
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
} from "../validators/NotificationValidator";

// RF35: rotas do sino. Candidato e responsável usam o mesmo par de rotas;
// o papel e o id da conta vêm da sessão.
export class NotificationController {
  constructor(private notifications: NotificationService) {}

  listController = asyncHandler(async (req: Request, res: Response) => {
    const query = listNotificationsQuerySchema.parse(req.query);
    const { accountId, role } = getAuth(res);

    const data = await this.notifications.listService(
      accountId,
      role,
      query,
    );

    const response: ApiResponse<NotificationListResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });

  markReadController = asyncHandler(async (req: Request, res: Response) => {
    const { id } = notificationIdParamSchema.parse(req.params);
    const { accountId, role } = getAuth(res);

    const data = await this.notifications.markReadService(
      accountId,
      role,
      id,
    );

    const response: ApiResponse<NotificationResult> = {
      status: "success",
      data,
    };
    res.status(200).json(response);
  });
}
