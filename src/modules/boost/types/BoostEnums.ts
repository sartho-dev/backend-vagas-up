// Vaga acelerada: o único pagamento do site (decisão de 23/12/2026). Toda
// vaga é publicada de graça; quem quer mais visibilidade paga por dia de
// destaque, por PIX, pelo Abacate Pay.
export enum BoostSituation {
  // PIX gerado, esperando o pagamento.
  PENDING = "pendente",
  // Pago: o destaque foi aplicado à vaga.
  PAID = "pago",
  // O PIX venceu sem pagamento.
  EXPIRED = "expirado",
}

export const MIN_BOOST_DAYS = 1;
export const MAX_BOOST_DAYS = 30;

// Sem configuração do admin, um dia custa R$ 1,00.
export const DEFAULT_BOOST_PRICE_PER_DAY_CENTS = 100;

// Validade do PIX gerado. Uma hora é tempo de sobra para pagar no banco, e
// um PIX velho esquecido não fica valendo dias.
export const BOOST_PIX_EXPIRES_IN_SECONDS = 60 * 60;
