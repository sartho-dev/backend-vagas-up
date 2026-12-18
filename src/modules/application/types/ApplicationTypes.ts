import { AccountRole } from "../../auth/types/AccountRole";
import { VacancyType } from "../../../shared/types/VacancyType";
import { EducationLevel } from "../../student/types/StudentEnums";
import { FormationStatus } from "../../formation/types/FormationEnums";
import { ApplicationSituation } from "./ApplicationEnums";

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

// RN-C8: o que o anunciante pode ver do candidato. CPF e data de nascimento
// ficam FORA deste tipo de propósito — o mapper nem os lê, para não haver
// como vazarem numa alteração futura.
export type CandidateForAdvertiserResult = {
  id: string;
  name: string;
  email: string;
  city: string;
  educationLevel: EducationLevel;
  phones: { number: string; isWhatsapp: boolean }[];
  formations: {
    id: string;
    level: EducationLevel;
    courseId: string | null;
    courseName: string | null;
    institution: string;
    status: FormationStatus;
    startDate: string;
    endDate: string | null;
  }[];
  bio: string | null;
  photoUrl: string | null;
  resumeUrl: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
  languages: { name: string; level: string }[];
  experiences: {
    company: string;
    role: string;
    startDate: string;
    endDate: string | null;
    description: string | null;
  }[];
  skills: string[];
  certifications: {
    name: string;
    issuer: string;
    issuedAt: string;
    expiresAt: string | null;
    credentialUrl: string | null;
  }[];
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
export type TransitionApplicationOutcome =
  | "updated"
  | "not_found"
  | "invalid_transition"
  | "positions_filled";
