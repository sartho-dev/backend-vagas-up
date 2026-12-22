import {
  SponsorshipPosition,
  SPONSORSHIP_POSITION_LABELS,
  SPONSORED_LABEL,
} from "../sponsorship/types/SponsorshipEnums";
import { AdvertiseSpace, SafetyCenterResult } from "./types/InfoTypes";

// RF36: caminho da Central de Segurança no front. Vai em toda resposta de
// vaga para o link aparecer na tela de cada vaga, e o front também o usa no
// rodapé e no cadastro.
export const SAFETY_CENTER_PATH = "/central-de-seguranca";

// RF36. O texto segue o princípio da seção 2.2 do SRS: o site só põe as
// partes em contato, não guarda documentos e não participa da contratação.
export const SAFETY_CENTER: SafetyCenterResult = {
  title: "Central de Segurança",
  intro:
    "O Estagiaqui só coloca candidatos e anunciantes em contato. Não " +
    "participamos da contratação e não guardamos documentos. Antes de " +
    "fechar qualquer acordo, confira a outra parte com as dicas abaixo.",
  audiences: [
    {
      id: "candidatos",
      title: "Para candidatos",
      sections: [
        {
          id: "golpes",
          title: "Como reconhecer um golpe",
          items: [
            "Nenhuma vaga séria cobra taxa de inscrição, curso obrigatório, uniforme, exame ou \"reserva de vaga\". Pedido de dinheiro é golpe.",
            "Desconfie de salário muito acima do normal para a função, de contratação sem entrevista e de pressa para você decidir.",
            "Desconfie de quem pede para continuar a conversa só por aplicativo de mensagem, sem nome de empresa ou endereço.",
          ],
        },
        {
          id: "verificar",
          title: "Como verificar o anunciante",
          items: [
            "Prefira anunciantes com o selo \"Verificado\": o administrador conferiu os dados deles.",
            "Pesquise o nome e o CNPJ da empresa. Confira se o endereço existe e se o site e as redes sociais batem com a vaga.",
            "Entrevista presencial deve ser em local comercial e em horário comercial. Avise alguém de confiança aonde vai.",
          ],
        },
        {
          id: "dados",
          title: "Cuidado com seus dados",
          items: [
            "Não envie foto de documento, senha, dados de cartão ou códigos recebidos por SMS antes de uma contratação formal.",
            "Seus documentos só devem ser entregues na contratação, para a própria empresa, e nunca por um link desconhecido.",
          ],
        },
      ],
    },
    {
      id: "anunciantes",
      title: "Para anunciantes",
      sections: [
        {
          id: "golpes",
          title: "Como reconhecer um golpe",
          items: [
            "O pagamento da vaga é só por PIX, para a chave mostrada na tela de pagamento do site. Ninguém do Estagiaqui pede pagamento por mensagem.",
            "Desconfie de candidato que pede dinheiro adiantado, transporte pago antes da entrevista ou acesso a sistemas da empresa.",
          ],
        },
        {
          id: "verificar",
          title: "Como verificar o candidato",
          items: [
            "Confira os documentos pessoalmente, na contratação. O site não verifica documentos de candidatos.",
            "Para estágio, confirme a matrícula com a instituição de ensino; o termo de compromisso é assinado entre empresa, estudante e instituição.",
          ],
        },
        {
          id: "links",
          title: "Cuidado com links e arquivos",
          items: [
            "Os links de currículo e portfólio são de domínios permitidos (Google Drive, OneDrive, Dropbox, LinkedIn, GitHub, Canva). Mesmo assim, não baixe executáveis.",
            "Desconfie de qualquer link que peça para você entrar com login e senha para ver um currículo.",
          ],
        },
      ],
    },
  ],
  common: [
    {
      id: "guarda",
      title: "O que o site guarda e o que não guarda",
      items: [
        "Guardamos os dados do cadastro, as vagas, as candidaturas e o histórico de mudanças de situação.",
        "Não guardamos documentos, comprovantes nem arquivos de currículo: só o link que o próprio candidato informa.",
        "O CPF e a data de nascimento do candidato nunca aparecem para anunciantes.",
      ],
    },
    {
      id: "denunciar",
      title: "Como denunciar",
      items: [
        "Em qualquer vaga, use o botão \"Denunciar\" e escolha o motivo: cobra dinheiro, vaga falsa, ofensiva ou outro.",
        "Com três denúncias de pessoas diferentes, a vaga sai do ar até o administrador analisar.",
        "Quem denuncia não é identificado ao anunciante.",
      ],
    },
  ],
};

// RF40: os espaços oferecidos. O texto vem da lista de posições do
// patrocínio (task 25), para a página e o painel não divergirem.
const SPACE_DESCRIPTIONS: Record<SponsorshipPosition, string> = {
  [SponsorshipPosition.TOP]:
    "Faixa no alto das páginas de busca e do mural, a primeira coisa que o visitante vê.",
  [SponsorshipPosition.SIDEBAR]:
    "Coluna ao lado dos resultados de busca e do mural, visível durante a navegação.",
  [SponsorshipPosition.FOOTER]:
    "Espaço no rodapé das páginas públicas.",
};

export const ADVERTISE_SPACES: AdvertiseSpace[] = Object.values(
  SponsorshipPosition,
).map((position) => ({
  position,
  label: SPONSORSHIP_POSITION_LABELS[position],
  description: SPACE_DESCRIPTIONS[position],
}));

export const ADVERTISE_PAGE = {
  title: "Anuncie aqui",
  intro:
    "Empresas de Campo Grande podem apoiar o Estagiaqui patrocinando um " +
    "espaço no site. O anúncio aparece com o rótulo \"" +
    SPONSORED_LABEL +
    "\" durante o período contratado.",
  rules: [
    `Todo anúncio aparece com o rótulo "${SPONSORED_LABEL}".`,
    "O anúncio fica no ar só no período contratado.",
    "Anúncios nunca aparecem dentro da página de uma vaga nem no fluxo de candidatura.",
    "O espaço de patrocínio não serve para divulgar vagas: vaga se publica pelo fluxo normal do site.",
  ],
  howToHire: [
    "Entre em contato com o administrador pelo canal abaixo.",
    "Combinamos espaço, período e valor, com contrato simples e nota fiscal.",
    "Você envia a imagem e o link por esse mesmo canal; o administrador cadastra o anúncio. Não há envio de imagem nem pagamento pelo site.",
  ],
};

