import { VacancyType } from "../../shared/types/VacancyType";

export const VACANCY_TYPE_LABELS: Record<VacancyType, string> = {
  [VacancyType.INTERNSHIP]: "Estágio",
  [VacancyType.EMPLOYMENT]: "Emprego",
  [VacancyType.APPRENTICE]: "Jovem aprendiz",
};

export const VERIFIED_SEAL = "✔ Anunciante verificado";

// Texto que vai para HTML ou SVG: título e nome do anunciante são digitados
// por quem anuncia, então tudo passa por aqui antes de entrar no markup.
export function escapeMarkup(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Quebra por palavra para caber na arte; corta com reticências se passar
// do número de linhas.
export function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;

  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1];
  kept[maxLines - 1] =
    last.length >= maxChars ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  return kept;
}
