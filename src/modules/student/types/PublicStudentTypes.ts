import { FormationStatus } from "../../formation/types/FormationEnums";
import { EducationLevel } from "./StudentEnums";

// RF19 / RN-C9: o mural é público, então o DTO é deliberadamente menor que
// qualquer perfil. Não há id, e-mail, telefone, currículo, portfólio,
// LinkedIn, CPF ou data de nascimento — nem para "facilitar o front".
// O que não está no tipo não tem como vazar numa alteração futura.
export type PublicMuralFormation = {
  level: EducationLevel;
  courseName: string | null;
  institution: string;
  status: FormationStatus;
};

export type PublicMuralCard = {
  // Primeiro nome + inicial do último sobrenome (não o nome completo).
  name: string;
  photoUrl: string | null;
  city: string;
  educationLevel: EducationLevel;
  principalFormation: PublicMuralFormation | null;
};

// RF19: o número por curso não é um cartão nem identifica ninguém. Ele conta
// todos os candidatos ativos com formação naquele curso, inclusive ocultos.
export type PublicCourseTotal = {
  courseId: string;
  courseName: string;
  total: number;
};

export type PublicMuralResult = {
  items: PublicMuralCard[];
  total: number;
  page: number;
  limit: number;
  courseTotals: PublicCourseTotal[];
};
