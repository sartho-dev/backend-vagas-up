import { BoostPackageDays, BoostSituation } from "./BoostEnums";

// O PIX que a tela de "Acelerar vaga" mostra.
export type BoostChargeResult = {
  id: string;
  days: number;
  amountCents: number;
  situation: BoostSituation;
  brCode: string;
  qrCodeBase64: string;
  pixExpiresAt: Date;
  paidAt: Date | null;
  boostEndsAt: Date | null;
};

// Um pacote à venda e se ele cabe na vaga agora.
export type BoostPackage = {
  days: BoostPackageDays;
  amountCents: number;
  // false: a vaga sai do ar antes de o pacote acabar.
  fits: boolean;
};

// GET /vacancies/:id/boost: o estado do destaque da vaga.
export type BoostStatusResult = {
  vacancyId: string;
  boostedUntil: Date | null;
  boosted: boolean;
  packages: BoostPackage[];
  // Quantos dias ainda cabem: o destaque não passa do fim da vaga.
  maxDays: number;
  available: boolean;
  // O PIX ainda em aberto, se houver.
  pending: BoostChargeResult | null;
};
