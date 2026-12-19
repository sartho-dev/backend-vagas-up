import { AccountRole } from "../../auth/types/AccountRole";
import { VacancyType } from "../../../shared/types/VacancyType";
import { CandidateForAdvertiserResult } from "../../student/types/CandidateForAdvertiserTypes";
import { ApplicationSituation } from "./ApplicationEnums";

export type { CandidateForAdvertiserResult };

// RNF07: quem mudou a situação. `null` identifica o SISTEMA (cancelamento
// automático — vaga encerrada ou anunciante desativado, tasks 22/23).
//
// O ator é polimórfico (candidato ou responsável) porque o projeto não tem
// tabela única de usuários — decisão D1, mesma dívida aceita em `sessions` e
// `single_use_tokens`. Por isso `changedBy` não tem FK no banco; o par
// `changedByRole` + `changedBy` sempre anda junto (CHECK na migration).
export type ApplicationHistoryActor = {
  id: string;
  role: AccountRole;
};

export type ApplicationHistoryResult = {
  id: string;
  previousSituation: ApplicationSituation;
  newSituation: ApplicationSituation;
  changedBy: ApplicationHistoryActor | null;
  note: string | null;
  changedAt: Date;
};

// RF17: o que o candidato vê ao acompanhar a candidatura — situação, a
// observação do anunciante e o histórico de mudanças (RNF07).
export type ApplicationResult = {
  id: string;
  vacancyId: string;
  vacancyTitle: string;
  vacancyType: VacancyType;
  vacancyCity: string;
  advertiserName: string;
  situation: ApplicationSituation;
  note: string | null;
  createdAt: Date;
  history: ApplicationHistoryResult[];
};

// RF26: visão do anunciante de uma candidatura às vagas dele.
export type AdvertiserApplicationResult = {
  id: string;
  vacancyId: string;
  situation: ApplicationSituation;
  note: string | null;
  createdAt: Date;
  history: ApplicationHistoryResult[];
  candidate: CandidateForAdvertiserResult;
};

// O repositório informa O QUE aconteceu; o service escolhe o status HTTP.
// `notificationIds` são as notificações gravadas na MESMA transação; o
// service as despacha por e-mail só depois do commit (RF35).
export type TransitionApplicationOutcome =
  | { status: "updated"; notificationIds: string[] }
  | { status: "not_found" }
  | { status: "invalid_transition" }
  | { status: "positions_filled" };
