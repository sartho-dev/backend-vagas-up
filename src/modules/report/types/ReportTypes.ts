import { AccountRole } from "../../auth/types/AccountRole";
import { VacancySituation } from "../../vacancy/types/VacancyEnums";
import { ReportReason, ReportSituation } from "./ReportEnums";

// RF31: o que o denunciante recebe ao registrar a denúncia. O autor não é
// identificado para o anunciante — e nenhuma rota do anunciante devolve
// denúncias.
export type ReportResult = {
  id: string;
  vacancyId: string;
  reason: ReportReason;
  description: string | null;
  situation: ReportSituation;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
};

// RF31 / RN-V7: item da fila do administrador. Só o admin vê quem
// denunciou; a resposta do anunciante nunca expõe estes campos.
export type ReportQueueItem = ReportResult & {
  reporterId: string;
  reporterRole: AccountRole;
  vacancy: {
    id: string;
    title: string;
    situation: VacancySituation;
    advertiserId: string;
    advertiserName: string;
  };
};

// RF31 / RN-V8: resultado do julgamento. O admin escolhe se, além de
// encerrar a vaga, também desativa o anunciante.
export type JudgeReportsResult = {
  vacancyId: string;
  situation: VacancySituation;
  resolvedReports: number;
  advertiserActive: boolean;
};

export type ReportQueueResult = {
  items: ReportQueueItem[];
  total: number;
  page: number;
  limit: number;
};
