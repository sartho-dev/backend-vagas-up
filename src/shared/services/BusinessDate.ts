// Data de calendário (YYYY-MM-DD) do instante no fuso de negócio. Usada
// onde a regra é por DIA, não por instante — ex.: o patrocínio vale "de 1º a
// 31 de março" em Campo Grande, não em UTC.
export function businessDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
