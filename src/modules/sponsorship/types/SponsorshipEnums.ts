// RF38 / RF40: os três espaços de patrocínio do site. Ficam aqui, e não na
// página "Anuncie aqui", porque o cadastro de patrocínio (task 25) usa a
// mesma lista — a página não pode prometer um espaço que o painel não tem.
export enum SponsorshipPosition {
  TOP = "topo",
  SIDEBAR = "lateral",
  FOOTER = "rodape",
}

export const SPONSORSHIP_POSITION_LABELS: Record<SponsorshipPosition, string> = {
  [SponsorshipPosition.TOP]: "Topo",
  [SponsorshipPosition.SIDEBAR]: "Lateral",
  [SponsorshipPosition.FOOTER]: "Rodapé",
};

// Rótulo obrigatório em todo anúncio exibido (RF38).
export const SPONSORED_LABEL = "Patrocinado";
