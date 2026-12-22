import { FormationStatus } from "../../formation/types/FormationEnums";
import { EducationLevel } from "./StudentEnums";

// RN-C8: o que o anunciante pode ver do candidato — tanto na candidatura
// (task 17) quanto no banco de talentos (task 18). CPF e data de nascimento
// ficam FORA deste tipo de propósito: o mapper nem os lê, para não haver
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
