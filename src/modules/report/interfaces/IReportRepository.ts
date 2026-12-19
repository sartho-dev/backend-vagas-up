import { AccountRole } from "../../auth/types/AccountRole";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import { Report } from "../schema/Report.schema";
import { ReportDecision, ReportReason } from "../types/ReportEnums";

export type CreateReportData = {
  vacancyId: string;
  reporterId: string;
  reporterRole: AccountRole;
  // Só para responsável: o anunciante do responsável autenticado, para
  // impedir que ele denuncie uma vaga da própria empresa.
  reporterAdvertiserId: string | null;
  reason: ReportReason;
  description: string | null;
  now: Date;
};

// O repositório informa O QUE aconteceu; o service escolhe o HTTP.
export type CreateReportOutcome =
  | { status: "created"; report: Report }
  | { status: "vacancy_not_found" }
  | { status: "own_advertiser" }
  | { status: "already_reported" };

export type ListOpenReportsOptions = {
  page: number;
  limit: number;
};

export type ListOpenReportsResult = {
  items: Report[];
  total: number;
};

export type JudgeReportsData = {
  vacancyId: string;
  adminId: string;
  decision: ReportDecision;
  deactivateAdvertiser: boolean;
  now: Date;
};

export type JudgeReportsOutcome =
  | {
      status: "judged";
      vacancy: Vacancy;
      resolvedReports: number;
      advertiserActive: boolean;
      // RF35: notificações gravadas na transação do julgamento; o service
      // despacha os e-mails depois do commit.
      notificationIds: string[];
    }
  | { status: "vacancy_not_found" }
  | { status: "no_open_reports" };

export interface IReportRepository {
  // RF31 / RN-V7: grava a denúncia e, na MESMA transação, trava a vaga,
  // confere posse/duplicidade e a suspende quando atinge 3 denúncias
  // abertas de usuários diferentes. O 23505 do UK (vaga, usuário) também
  // vira "already_reported", para a corrida não virar 500.
  create(data: CreateReportData): Promise<CreateReportOutcome>;

  // RF31: fila do admin, só denúncias `aberta`, da mais antiga para a mais
  // recente, com a vaga e o anunciante carregados para a tela de julgamento.
  listOpenReports(
    options: ListOpenReportsOptions,
  ): Promise<ListOpenReportsResult>;

  // RF31 / RN-V8, numa transação só: trava a vaga, resolve TODAS as
  // denúncias abertas dela com o admin e a data, e aplica a decisão:
  // - procedente: encerra a vaga (cancelando as candidaturas em andamento
  //   com histórico do sistema) e, se pedido, desativa o anunciante;
  // - improcedente: devolve a vaga para aberta somente se estava suspensa.
  judge(data: JudgeReportsData): Promise<JudgeReportsOutcome>;
}
