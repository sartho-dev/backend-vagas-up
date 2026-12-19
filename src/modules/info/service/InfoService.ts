import { SettingService } from "../../pricing/service/SettingService";
import { SettingKey } from "../../pricing/types/PricingEnums";
import {
  ADVERTISE_PAGE,
  ADVERTISE_SPACES,
  SAFETY_CENTER,
} from "../InfoContent";
import { AdvertisePageResult, SafetyCenterResult } from "../types/InfoTypes";

// RF36 / RF40: páginas públicas, sem login. Nenhum método recebe identidade.
export class InfoService {
  constructor(private settings: SettingService) {}

  safetyCenterService(): SafetyCenterResult {
    return SAFETY_CENTER;
  }

  // RF40: o contato vem da configuração, para o admin trocar sem deploy.
  async advertisePageService(): Promise<AdvertisePageResult> {
    const contact = await this.settings.valueOfService(
      SettingKey.SPONSORSHIP_CONTACT,
    );

    return {
      ...ADVERTISE_PAGE,
      spaces: ADVERTISE_SPACES,
      contact,
    };
  }
}
