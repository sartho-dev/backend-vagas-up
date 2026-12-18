import { EducationLevel } from "../types/StudentEnums";
import { FormationStatus } from "../../formation/types/FormationEnums";
import { PublicCourseTotal } from "../types/PublicStudentTypes";

// Linhas cruas do mural: só as colunas que o cartão e os totais usam. A
// entidade Student não é carregada — CPF, nascimento, e-mail, links etc. nem
// saem do banco nesta consulta.
export type PublicMuralCandidateRow = {
  id: string;
  name: string;
  photoUrl: string | null;
  city: string;
  educationLevel: EducationLevel;
};

export type PublicMuralFormationRow = {
  id: string;
  studentId: string;
  level: EducationLevel;
  courseName: string | null;
  institution: string;
  status: FormationStatus;
  startDate: string;
};

export interface IPublicStudentRepository {
  // RF19 / RN-C9: cartões ativos e com visibilidade `publico`, paginados.
  listPublicCards(params: {
    page: number;
    pageSize: number;
  }): Promise<{ items: PublicMuralCandidateRow[]; total: number }>;

  // RF19: todas as formações dos candidatos da página, em UMA consulta.
  findFormationsForStudents(
    studentIds: string[],
  ): Promise<PublicMuralFormationRow[]>;

  // RF19: total por curso, inclusive os ocultos, numa única agregação.
  listCourseTotals(): Promise<PublicCourseTotal[]>;
}
