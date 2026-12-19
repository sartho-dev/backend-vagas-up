import { SponsorshipPosition } from "./SponsorshipEnums";

export type SponsorshipAdminResult = {
  id: string;
  sponsor: string;
  imageUrl: string;
  link: string;
  position: SponsorshipPosition;
  startsOn: string;
  endsOn: string;
  monthlyValue: number | null;
  createdBy: string;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  // Se está no ar hoje, no fuso de negócio.
  activeToday: boolean;
};

// RF38: o que o visitante vê. Sem valor, sem quem cadastrou, e sempre com o
// rótulo "Patrocinado".
export type PublicSponsorshipResult = {
  id: string;
  sponsor: string;
  imageUrl: string;
  link: string;
  position: SponsorshipPosition;
  label: string;
};
