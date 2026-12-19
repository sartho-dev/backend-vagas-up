// RF43: o marcador de origem que vem nos links divulgados (`?origem=instagram`).
// É texto livre de quem monta o link, então é normalizado e limitado: só
// letras minúsculas, números, `-` e `_`, até 30 caracteres. Fora disso é
// ignorado — nunca 400, porque um link compartilhado com marcador torto
// precisa continuar abrindo a vaga.
const ORIGIN_PATTERN = /^[a-z0-9_-]{1,30}$/;

export function parseOrigin(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const origin = raw.trim().toLowerCase();
  return ORIGIN_PATTERN.test(origin) ? origin : null;
}
