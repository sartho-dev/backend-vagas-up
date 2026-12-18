import {
  IPublicStudentRepository,
  PublicMuralFormationRow,
} from "../interfaces/IPublicStudentRepository";
import {
  PublicMuralCard,
  PublicMuralFormation,
  PublicMuralResult,
} from "../types/PublicStudentTypes";
import { EDUCATION_LEVEL_ORDER } from "../types/StudentEnums";
import { FormationStatus } from "../../formation/types/FormationEnums";
import { PUBLIC_MURAL_PAGE_SIZE } from "../validators/PublicStudentValidator";

// RN-C2: a escolaridade tem ordem fixa; o mural usa a mesma para escolher a
// formação principal.
const STATUS_ORDER: Record<FormationStatus, number> = {
  [FormationStatus.IN_PROGRESS]: 0,
  [FormationStatus.COMPLETED]: 1,
  [FormationStatus.LOCKED]: 2,
};

// Nomes que não são sobrenome de verdade em português. "Ana Maria de Souza"
// vira "Ana S.", e não "Ana D.".
const NAME_PARTICLES = new Set(["de", "da", "do", "das", "dos", "e"]);

// RF19: primeiro nome + inicial do sobrenome. O nome completo nunca sai do
// service; a abreviação é feita aqui, imediatamente antes de montar o DTO.
export function abbreviateCandidateName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";

  const firstName = parts[0];
  const rest = parts.slice(1);
  const surnameParts = rest.filter(
    (part) => !NAME_PARTICLES.has(part.toLocaleLowerCase("pt-BR")),
  );
  const surname =
    surnameParts[surnameParts.length - 1] ?? rest[rest.length - 1];

  if (!surname) return firstName;

  return `${firstName} ${surname
    .charAt(0)
    .toLocaleUpperCase("pt-BR")}.`;
}

// RF19: "formação principal" é definida assim para o mural não depender da
// ordem em que as linhas foram cadastradas:
//   1. maior escolaridade (ordem da RN-C2);
//   2. em andamento antes de concluída, antes de trancada;
//   3. início mais recente;
//   4. id como desempate estável.
// Sem nenhuma formação, o cartão mostra `principalFormation: null`.
function comparePrincipalFormation(
  a: PublicMuralFormationRow,
  b: PublicMuralFormationRow,
): number {
  const levelDiff =
    EDUCATION_LEVEL_ORDER.indexOf(b.level) -
    EDUCATION_LEVEL_ORDER.indexOf(a.level);
  if (levelDiff !== 0) return levelDiff;

  const statusDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
  if (statusDiff !== 0) return statusDiff;

  const startDateDiff = b.startDate.localeCompare(a.startDate);
  if (startDateDiff !== 0) return startDateDiff;

  return a.id.localeCompare(b.id);
}

function pickPrincipalFormation(
  formations: PublicMuralFormationRow[],
): PublicMuralFormation | null {
  if (formations.length === 0) return null;

  const principal = [...formations].sort(comparePrincipalFormation)[0];

  return {
    level: principal.level,
    courseName: principal.courseName,
    institution: principal.institution,
    status: principal.status,
  };
}

function groupByStudent(
  formations: PublicMuralFormationRow[],
): Map<string, PublicMuralFormationRow[]> {
  const map = new Map<string, PublicMuralFormationRow[]>();

  for (const formation of formations) {
    const list = map.get(formation.studentId);
    if (list) list.push(formation);
    else map.set(formation.studentId, [formation]);
  }

  return map;
}

function toCard(
  row: {
    id: string;
    name: string;
    photoUrl: string | null;
    city: string;
    educationLevel: PublicMuralCard["educationLevel"];
  },
  formations: PublicMuralFormationRow[],
): PublicMuralCard {
  return {
    name: abbreviateCandidateName(row.name),
    photoUrl: row.photoUrl,
    city: row.city,
    educationLevel: row.educationLevel,
    principalFormation: pickPrincipalFormation(formations),
  };
}

// RF19 / RN-C9: a parte pública do mural. Nenhum método recebe identidade,
// e o DTO só contém os campos resumidos permitidos.
export class PublicStudentService {
  constructor(private repository: IPublicStudentRepository) {}

  async listMuralService(options: {
    page: number;
  }): Promise<PublicMuralResult> {
    const { items, total } = await this.repository.listPublicCards({
      page: options.page,
      pageSize: PUBLIC_MURAL_PAGE_SIZE,
    });

    const [formations, courseTotals] = await Promise.all([
      this.repository.findFormationsForStudents(items.map((item) => item.id)),
      this.repository.listCourseTotals(),
    ]);
    const byStudent = groupByStudent(formations);

    return {
      items: items.map((item) =>
        toCard(item, byStudent.get(item.id) ?? []),
      ),
      total,
      page: options.page,
      limit: PUBLIC_MURAL_PAGE_SIZE,
      courseTotals,
    };
  }
}
