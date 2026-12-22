import { AppError } from "../../../shared/errors/AppError";
import { businessDate } from "../../../shared/services/BusinessDate";
import { ISponsorshipRepository } from "../interfaces/ISponsorshipRepository";
import { Sponsorship } from "../schema/Sponsorship.schema";
import { SPONSORED_LABEL } from "../types/SponsorshipEnums";
import {
  PublicSponsorshipResult,
  SponsorshipAdminResult,
} from "../types/SponsorshipTypes";
import {
  CreateSponsorshipInput,
  ListSponsorshipsQuery,
  PERIOD_MESSAGE,
  PublicSponsorshipsQuery,
  UpdateSponsorshipInput,
} from "../validators/SponsorshipValidator";

const NOT_FOUND = "Patrocínio não encontrado";

function isActive(sponsorship: Sponsorship, day: string): boolean {
  return sponsorship.startsOn <= day && sponsorship.endsOn >= day;
}

function toAdminResult(
  sponsorship: Sponsorship,
  day: string,
): SponsorshipAdminResult {
  return {
    id: sponsorship.id,
    sponsor: sponsorship.sponsor,
    imageUrl: sponsorship.imageUrl,
    link: sponsorship.link,
    position: sponsorship.position,
    startsOn: sponsorship.startsOn,
    endsOn: sponsorship.endsOn,
    monthlyValue: sponsorship.monthlyValue,
    createdBy: sponsorship.createdBy,
    updatedBy: sponsorship.updatedBy,
    createdAt: sponsorship.createdAt,
    updatedAt: sponsorship.updatedAt,
    activeToday: isActive(sponsorship, day),
  };
}

function toPublicResult(sponsorship: Sponsorship): PublicSponsorshipResult {
  return {
    id: sponsorship.id,
    sponsor: sponsorship.sponsor,
    imageUrl: sponsorship.imageUrl,
    link: sponsorship.link,
    position: sponsorship.position,
    label: SPONSORED_LABEL,
  };
}

// RF38: cadastro pelo admin e exibição pública só no período.
export class SponsorshipService {
  constructor(
    private repository: ISponsorshipRepository,
    private timeZone: string,
    private now: () => Date = () => new Date(),
  ) {}

  private today(): string {
    return businessDate(this.now(), this.timeZone);
  }

  async createService(
    adminId: string,
    input: CreateSponsorshipInput,
  ): Promise<SponsorshipAdminResult> {
    const created = await this.repository.create({
      ...input,
      createdBy: adminId,
    });
    return toAdminResult(created, this.today());
  }

  async listService(query: ListSponsorshipsQuery) {
    const { items, total } = await this.repository.list(query.page, query.limit);
    const day = this.today();
    return {
      items: items.map((item) => toAdminResult(item, day)),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async getService(id: string): Promise<SponsorshipAdminResult> {
    const sponsorship = await this.repository.findById(id);
    if (!sponsorship) throw new AppError(NOT_FOUND, 404);
    return toAdminResult(sponsorship, this.today());
  }

  async updateService(
    adminId: string,
    id: string,
    input: UpdateSponsorshipInput,
  ): Promise<SponsorshipAdminResult> {
    const current = await this.repository.findById(id);
    if (!current) throw new AppError(NOT_FOUND, 404);

    // PATCH parcial: o período é conferido com o valor gravado do lado que
    // não veio. O CHECK do banco é a garantia final.
    const startsOn = input.startsOn ?? current.startsOn;
    const endsOn = input.endsOn ?? current.endsOn;
    if (endsOn < startsOn) throw new AppError(PERIOD_MESSAGE, 400);

    const updated = await this.repository.update(id, input, adminId, this.now());
    if (!updated) throw new AppError(NOT_FOUND, 404);
    return toAdminResult(updated, this.today());
  }

  async removeService(id: string): Promise<void> {
    if (!(await this.repository.remove(id))) {
      throw new AppError(NOT_FOUND, 404);
    }
  }

  // RF38: público, sem login. Fora do período não é devolvido.
  async listPublicService(
    query: PublicSponsorshipsQuery,
  ): Promise<PublicSponsorshipResult[]> {
    const items = await this.repository.listActive(this.today(), query.position);
    return items.map(toPublicResult);
  }
}
