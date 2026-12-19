import { Sponsorship } from "../schema/Sponsorship.schema";
import { SponsorshipPosition } from "../types/SponsorshipEnums";

export type SponsorshipData = {
  sponsor: string;
  imageUrl: string;
  link: string;
  position: SponsorshipPosition;
  startsOn: string;
  endsOn: string;
  monthlyValue: number | null;
};

export interface ISponsorshipRepository {
  create(data: SponsorshipData & { createdBy: string }): Promise<Sponsorship>;
  findById(id: string): Promise<Sponsorship | null>;
  // Admin: todos, os mais recentes primeiro.
  list(page: number, limit: number): Promise<{ items: Sponsorship[]; total: number }>;
  update(
    id: string,
    data: Partial<SponsorshipData>,
    updatedBy: string,
    now: Date,
  ): Promise<Sponsorship | null>;
  remove(id: string): Promise<boolean>;
  // RF38: só os que estão no período no dia informado.
  listActive(day: string, position?: SponsorshipPosition): Promise<Sponsorship[]>;
}
