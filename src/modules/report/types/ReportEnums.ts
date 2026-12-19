export enum ReportReason {
  MONEY = "cobra_dinheiro",
  FAKE = "falsa",
  OFFENSIVE = "ofensiva",
  OTHER = "outro",
}

export enum ReportSituation {
  OPEN = "aberta",
  UPHELD = "procedente",
  DISMISSED = "improcedente",
}

// RN-V8: decisão do administrador sobre a denúncia. `procedente` encerra a
// vaga e `improcedente` a devolve para aberta.
export enum ReportDecision {
  UPHELD = "procedente",
  DISMISSED = "improcedente",
}

// RN-V7: a vaga passa a suspensa ao acumular 3 denúncias de usuários
// diferentes. O UK (vaga, usuário) garante que contar linhas abertas é
// contar usuários distintos.
export const REPORT_SUSPENSION_THRESHOLD = 3;
