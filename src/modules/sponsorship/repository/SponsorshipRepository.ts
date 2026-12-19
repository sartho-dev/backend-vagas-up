import { LessThanOrEqual, MoreThanOrEqual, Repository } from "typeorm";
import {
  ISponsorshipRepository,
  SponsorshipData,
} from "../interfaces/ISponsorshipRepository";
import { Sponsorship } from "../schema/Sponsorship.schema";
import { SponsorshipPosition } from "../types/SponsorshipEnums";

export class SponsorshipRepository implements ISponsorshipRepository {
  constructor(private repository: Repository<Sponsorship>) {}

  async create(
    data: SponsorshipData & { createdBy: string },
  ): Promise<Sponsorship> {
    return await this.repository.save(this.repository.create(data));
  }

  async findById(id: string): Promise<Sponsorship | null> {
    return await this.repository.findOne({ where: { id } });
  }

  async list(
    page: number,
    limit: number,
  ): Promise<{ items: Sponsorship[]; total: number }> {
    const [items, total] = await this.repository.findAndCount({
      order: { startsOn: "DESC", createdAt: "DESC", id: "DESC" },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total };
  }

  async update(
    id: string,
    data: Partial<SponsorshipData>,
    updatedBy: string,
    now: Date,
  ): Promise<Sponsorship | null> {
    const result = await this.repository.update(
      { id },
      { ...data, updatedBy, updatedAt: now },
    );
    if (!result.affected) return null;
    return await this.findById(id);
  }

  // Nada referencia `sponsorships`, então apagar não quebra FK. Remover é o
  // caminho para um cadastro errado; terminar antes é só encurtar o `fim`.
  async remove(id: string): Promise<boolean> {
    const result = await this.repository.delete({ id });
    return Boolean(result.affected);
  }

  async listActive(
    day: string,
    position?: SponsorshipPosition,
  ): Promise<Sponsorship[]> {
    return await this.repository.find({
      where: {
        startsOn: LessThanOrEqual(day),
        endsOn: MoreThanOrEqual(day),
        ...(position ? { position } : {}),
      },
      // Ordem estável: quem começou antes aparece antes.
      order: { position: "ASC", startsOn: "ASC", id: "ASC" },
    });
  }
}
