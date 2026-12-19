// RF36 / RF40: as páginas públicas são conteúdo estruturado (título, seções,
// itens), não HTML. O front decide a apresentação; a API garante o texto.
export type InfoSection = {
  id: string;
  title: string;
  items: string[];
};

export type SafetyCenterResult = {
  title: string;
  intro: string;
  audiences: {
    id: "candidatos" | "anunciantes";
    title: string;
    sections: InfoSection[];
  }[];
  // O que o site guarda e o que não guarda, e como denunciar, valem para os
  // dois públicos.
  common: InfoSection[];
};

export type AdvertiseSpace = {
  position: string;
  label: string;
  description: string;
};

export type AdvertisePageResult = {
  title: string;
  intro: string;
  spaces: AdvertiseSpace[];
  rules: string[];
  howToHire: string[];
  // RF40: contato do administrador, lido da configuração
  // `sponsorship_contact`. Nulo enquanto o admin não configurar.
  contact: string | null;
};
