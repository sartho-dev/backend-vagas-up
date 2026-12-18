// RN-C1 / P4: idade mínima no cadastro. A v4.9 define 14 anos (idade legal
// do jovem aprendiz, CLT art. 428). A história de usuário da seção 7 do SRS
// ainda diz 16 — contradição decidida em favor da RN-C1 (14) em 17/10/2026.
// A constante fica em um ponto só para a P4 (conferência jurídica) mudar
// isso numa linha.
export const MIN_AGE_YEARS = 14;

// Pega ano/mês/dia no fuso de negócio (America/Campo_Grande), não em UTC.
// `Intl` resolve sem dependência extra (date-fns-tz etc.).
function localDateParts(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const get = (type: string): number =>
    Number(parts.find((p) => p.type === type)!.value);

  return { year: get("year"), month: get("month"), day: get("day") };
}

// Idade completa em anos, com precisão de dia, no fuso informado.
// Exportada para a RN-VG9 (candidatura, task 16) comparar a idade do
// candidato com os limites de cada tipo de vaga — jovem aprendiz (14 a 24),
// emprego/estágio (a partir de 16) e vaga que exige maior de idade.
export function ageInYears(
  birthDate: string,
  now: Date,
  timeZone: string,
): number {
  const [birthYear, birthMonth, birthDay] = birthDate.split("-").map(Number);
  const today = localDateParts(now, timeZone);

  let age = today.year - birthYear;
  if (
    today.month < birthMonth ||
    (today.month === birthMonth && today.day < birthDay)
  ) {
    age -= 1;
  }

  return age;
}

// RN-C1: idade mínima no cadastro. Construída sobre ageInYears para a
// contagem de anos viver num lugar só.
export function hasMinimumAge(
  birthDate: string,
  minYears: number,
  now: Date,
  timeZone: string,
): boolean {
  return ageInYears(birthDate, now, timeZone) >= minYears;
}
