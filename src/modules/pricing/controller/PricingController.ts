import { Request, Response } from "express";
import { asyncHandler } from "../../../shared/middleware/asyncHandler";
import { ApiResponse } from "../../../shared/types/ApiResponse";
import { getAuth } from "../../auth/types/AccountRole";
import { SettingService } from "../service/SettingService";
import { SettingResult } from "../types/PricingTypes";
import {
  settingKeyParamSchema,
  updateSettingSchemaFor,
} from "../validators/PricingValidator";

// CONFIGURACAO: chaves que só o administrador edita (inclui o preço por dia
// para acelerar uma vaga). A tabela de preço por vaga saiu em 23/12/2026,
// quando toda vaga passou a ser gratuita.
export class PricingController {
  constructor(private settings: SettingService) {}

  listSettingsController = asyncHandler(
    async (_req: Request, res: Response) => {
      const data = await this.settings.listService();

      const response: ApiResponse<SettingResult[]> = {
        status: "success",
        data,
      };
      res.status(200).json(response);
    },
  );

  updateSettingController = asyncHandler(
    async (req: Request, res: Response) => {
      const { key } = settingKeyParamSchema.parse(req.params);
      // O corpo depende da chave: o link da comunidade exige https, o
      // contato é texto livre.
      const { value } = updateSettingSchemaFor(key).parse(req.body);
      const { accountId } = getAuth(res);

      const data = await this.settings.updateService(accountId, key, value);

      const response: ApiResponse<SettingResult> = { status: "success", data };
      res.status(200).json(response);
    },
  );
}
