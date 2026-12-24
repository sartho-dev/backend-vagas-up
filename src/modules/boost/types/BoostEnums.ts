// Vaga acelerada: o único pagamento do site (decisão de 23/12/2026). Toda
// vaga é publicada de graça; quem quer mais visibilidade compra um pacote de
// dias de destaque, por PIX, pelo Abacate Pay.
export enum BoostSituation {
  // PIX gerado, esperando o pagamento.
  PENDING = "pendente",
  // Pago: o destaque foi aplicado à vaga.
  PAID = "pago",
  // O PIX venceu sem pagamento.
  EXPIRED = "expirado",
}

// Pacotes de destaque (decisão de 23/12/2026). Eram dias soltos a R$ 1,00,
// mas o Abacate Pay cobra uma taxa FIXA por PIX: num PIX pequeno ela come
// quase tudo (ou dá prejuízo). Com pacotes, a menor compra já paga a taxa.
export const BOOST_PACKAGE_DAYS = [7, 15, 30] as const;
export type BoostPackageDays = (typeof BOOST_PACKAGE_DAYS)[number];

// Preço padrão de cada pacote, em centavos, quando o admin não configurou.
// Barato de propósito, para o site que está começando, mas acima da taxa do
// Abacate Pay até no pior caso (R$ 2,50 por PIX). O pacote maior sai mais em
// conta por dia, onde a taxa pesa menos.
export const DEFAULT_BOOST_PACKAGE_PRICE_CENTS: Record<BoostPackageDays, number> = {
  7: 490,
  15: 890,
  30: 1490,
};

// Validade do PIX gerado. Uma hora é tempo de sobra para pagar no banco, e
// um PIX velho esquecido não fica valendo dias.
export const BOOST_PIX_EXPIRES_IN_SECONDS = 60 * 60;
