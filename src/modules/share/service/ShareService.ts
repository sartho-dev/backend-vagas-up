import { AppError } from "../../../shared/errors/AppError";
import { VerificationStatus } from "../../advertiser/types/AdvertiserEnums";
import { IAdvertiserRepository } from "../../advertiser/interfaces/IAdvertiserRepository";
import { IVacancyRepository } from "../../vacancy/interfaces/IVacancyRepository";
import { parseOrigin } from "../../origin/AccessOrigin";
import {
  escapeMarkup,
  VACANCY_TYPE_LABELS,
  VERIFIED_SEAL,
  wrapText,
} from "../ShareText";

export type ShareConfig = {
  // Front: onde a pessoa de fato vê a vaga.
  appBaseUrl: string;
  // API: onde fica a página de compartilhamento que os crawlers leem.
  shareBaseUrl: string;
  // Imagem padrão do cartão (og:image). Vazia, o cartão sai só com texto.
  ogImageUrl: string;
};

export type ArtFormat = "post" | "story";

const ART_SIZES: Record<ArtFormat, { width: number; height: number }> = {
  post: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
};

export function sharePath(slug: string): string {
  return `/compartilhar/vagas/${slug}`;
}

// RF42: compartilhamento da vaga.
//
// O site é um SPA: o WhatsApp e o Instagram não executam JavaScript, então
// não enxergam metatags montadas no navegador. A página de compartilhamento
// é servida pela API, com as metatags Open Graph já no HTML, e manda a pessoa
// para a página da vaga no front.
export class ShareService {
  constructor(
    private vacancies: IVacancyRepository,
    private advertisers: IAdvertiserRepository,
    private config: ShareConfig,
  ) {}

  shareUrl(slug: string): string {
    return `${this.config.shareBaseUrl.replace(/\/$/, "")}${sharePath(slug)}`;
  }

  // Devolve o HTML e o status. Vaga que não está no ar responde 404, mas
  // ainda com HTML que leva a pessoa à busca — o link pode ter sido
  // compartilhado quando a vaga estava aberta.
  async sharePageService(
    slug: string,
    rawOrigin: unknown,
  ): Promise<{ status: number; html: string }> {
    const base = this.config.appBaseUrl.replace(/\/$/, "");
    const origin = parseOrigin(rawOrigin);
    const query = origin ? `?origem=${encodeURIComponent(origin)}` : "";
    const vacancy = await this.vacancies.findPublicBySlug(slug, new Date());

    if (!vacancy) {
      return {
        status: 404,
        html: redirectPage({
          title: "Vaga não encontrada · Estagiaqui",
          description: "Esta vaga não está mais disponível. Veja outras vagas no Estagiaqui.",
          target: `${base}/vagas${query}`,
          imageUrl: this.config.ogImageUrl,
        }),
      };
    }

    const typeLabel = VACANCY_TYPE_LABELS[vacancy.type];
    const verified =
      vacancy.advertiser.verification === VerificationStatus.VERIFIED;
    const descriptionParts = [
      `${typeLabel} em ${vacancy.city}`,
      vacancy.advertiser.displayName,
      ...(verified ? [VERIFIED_SEAL] : []),
    ];

    return {
      status: 200,
      html: redirectPage({
        title: `${vacancy.title} · ${typeLabel} · ${vacancy.city}`,
        description: descriptionParts.join(" · "),
        target: `${base}/vagas/${vacancy.slug}${query}`,
        imageUrl: this.config.ogImageUrl,
      }),
    };
  }

  // RF42: arte da vaga para o Instagram, em SVG. O painel do admin converte
  // para PNG no navegador (canvas) na hora de baixar — gerar PNG aqui exigiria
  // uma biblioteca nativa de imagem e fontes instaladas no container.
  async artService(vacancyId: string, format: ArtFormat): Promise<string> {
    const vacancy = await this.vacancies.findById(vacancyId);

    if (!vacancy) {
      throw new AppError("Vaga não encontrada", 404);
    }
    if (!vacancy.slug || !vacancy.publishedAt) {
      throw new AppError("Só vaga publicada tem arte para divulgação", 409);
    }

    const advertiser = await this.advertisers.findById(vacancy.advertiserId);
    const verified = advertiser?.verification === VerificationStatus.VERIFIED;
    const base = this.config.appBaseUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

    return renderArt({
      format,
      title: vacancy.title,
      typeLabel: VACANCY_TYPE_LABELS[vacancy.type],
      city: vacancy.city,
      advertiserName: advertiser?.displayName ?? "",
      verified,
      address: `${base}/vagas/${vacancy.slug}`,
    });
  }
}

function redirectPage(page: {
  title: string;
  description: string;
  target: string;
  imageUrl: string;
}): string {
  const title = escapeMarkup(page.title);
  const description = escapeMarkup(page.description);
  const target = escapeMarkup(page.target);
  const image = page.imageUrl
    ? `\n    <meta property="og:image" content="${escapeMarkup(page.imageUrl)}">`
    : "";

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <title>${title}</title>
    <meta name="description" content="${description}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Estagiaqui">
    <meta property="og:locale" content="pt_BR">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${target}">${image}
    <meta name="twitter:card" content="${page.imageUrl ? "summary_large_image" : "summary"}">
    <link rel="canonical" href="${target}">
    <meta http-equiv="refresh" content="0; url=${target}">
  </head>
  <body>
    <p><a href="${target}">${title}</a></p>
  </body>
</html>
`;
}

function renderArt(art: {
  format: ArtFormat;
  title: string;
  typeLabel: string;
  city: string;
  advertiserName: string;
  verified: boolean;
  address: string;
}): string {
  const { width, height } = ART_SIZES[art.format];
  const story = art.format === "story";
  const titleLines = wrapText(art.title, 22, story ? 5 : 4);
  const titleTop = story ? 620 : 330;
  const lineHeight = 92;
  const afterTitle = titleTop + titleLines.length * lineHeight + 30;

  const titleText = titleLines
    .map(
      (line, index) =>
        `<text x="90" y="${titleTop + index * lineHeight}" font-size="80" font-weight="700" fill="#ffffff">${escapeMarkup(line)}</text>`,
    )
    .join("\n  ");

  const seal = art.verified
    ? `<text x="90" y="${afterTitle + 150}" font-size="40" font-weight="700" fill="#7CE3A1">${escapeMarkup(VERIFIED_SEAL)}</text>`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter, Arial, Helvetica, sans-serif">
  <rect width="${width}" height="${height}" fill="#14325C"/>
  <rect x="0" y="0" width="${width}" height="18" fill="#F2B705"/>
  <text x="90" y="${story ? 260 : 150}" font-size="44" font-weight="700" fill="#F2B705">ESTAGIAQUI · VAGA</text>
  <rect x="90" y="${story ? 380 : 190}" rx="28" width="${art.typeLabel.length * 26 + 80}" height="76" fill="#F2B705"/>
  <text x="130" y="${story ? 432 : 242}" font-size="40" font-weight="700" fill="#14325C">${escapeMarkup(art.typeLabel)}</text>
  ${titleText}
  <text x="90" y="${afterTitle + 30}" font-size="44" fill="#DCE6F2">📍 ${escapeMarkup(art.city)}</text>
  <text x="90" y="${afterTitle + 95}" font-size="40" fill="#DCE6F2">${escapeMarkup(art.advertiserName)}</text>
  ${seal}
  <text x="90" y="${height - 150}" font-size="38" fill="#DCE6F2">Veja e candidate-se em</text>
  <text x="90" y="${height - 95}" font-size="40" font-weight="700" fill="#ffffff">${escapeMarkup(art.address)}</text>
</svg>
`;
}
