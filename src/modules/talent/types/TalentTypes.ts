import {
  EducationLevel,
  ProfileVisibility,
} from "../../student/types/StudentEnums";
import { FormationStatus } from "../../formation/types/FormationEnums";
import { Contact } from "../schema/Contact.schema";

// RF27: filtros combináveis da busca do banco de talentos. `page` é a
// paginação; o tamanho da página é fixo no service (RNF04).
export type SearchTalentOptions = {
  educationLevel?: EducationLevel;
  courseId?: string;
  city?: string;
  keyword?: string;
  skill?: string;
  language?: string;
  page: number;
  limit: number;
};

// RF27 / RN-C8: resumo de um candidato na busca. Nome, cidade, escolaridade,
// formação principal, habilidades e idiomas dão o cartão; e-mail, telefone,
// link de currículo e CPF ficam para o perfil completo (e CPF nunca sai).
export type TalentCandidateSummary = {
  id: string;
  name: string;
  city: string;
  educationLevel: EducationLevel;
  visibility: ProfileVisibility;
  photoUrl: string | null;
  bio: string | null;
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
  skills: string[];
  languages: { name: string; level: string }[];
};

export type TalentSearchResult = {
  items: TalentCandidateSummary[];
  total: number;
  page: number;
  limit: number;
};

// RF27: mensagem de interesse gravada em `contacts`.
export type ContactResult = {
  id: string;
  advertiserId: string;
  candidateId: string;
  sentBy: string;
  message: string;
  createdAt: Date;
};

export function toContactResult(contact: Contact): ContactResult {
  return {
    id: contact.id,
    advertiserId: contact.advertiserId,
    candidateId: contact.candidateId,
    sentBy: contact.sentBy,
    message: contact.message,
    createdAt: contact.createdAt,
  };
}
