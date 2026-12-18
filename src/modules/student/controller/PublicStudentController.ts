import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { PublicStudentService } from "../service/PublicStudentService";
import { PublicMuralResult } from "../types/PublicStudentTypes";
import { publicMuralQuerySchema } from "../validators/PublicStudentValidator";

// RF19: sem login. Nenhum método lê `res.locals.auth` — não há autenticação
// nesta rota, e o mural não personaliza nada por visitante.
export class PublicStudentController {
  constructor(private publicStudents: PublicStudentService) {}

  listMuralController = asyncHandler(async (req: Request, res: Response) => {
    const query = publicMuralQuerySchema.parse(req.query);

    const data = await this.publicStudents.listMuralService(query);

    const response: ApiResponse<PublicMuralResult> = {
      status: "success",
      data,
    };

    res.status(200).json(response);
  });
}
