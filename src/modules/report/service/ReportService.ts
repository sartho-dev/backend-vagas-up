import { AppError } from "../../../shared/errors/AppError";
import { IResponsibleRepository } from "../../advertiser/interfaces/IResponsibleRepository";
import { AccountRole } from "../../auth/types/AccountRole";
import { NotificationEmailDispatcher } from "../../notification/service/NotificationEmailDispatcher";
import { IReportRepository } from "../interfaces/IReportRepository";
import { Report } from "../schema/Report.schema";
import {
  JudgeReportsResult,
  ReportQueueItem,
  ReportQueueResult,
  ReportResult,
} from "../types/ReportTypes";
import {
  CreateReportInput,
  JudgeReportsInput,
  ReportQueueQuery,
} from "../validators/ReportValidator";

function toReportResult(report: Report): ReportResult {
  return {
    id: report.id,
    vacancyId: report.vacancyId,
    reason: report.reason,
    description: report.description,
    situation: report.situation,
    resolvedBy: report.resolvedBy,
    resolvedAt: report.resolvedAt,
    createdAt: report.createdAt,
  };
}

function toQueueItem(report: Report): ReportQueueItem {
  return {
    ...toReportResult(report),
    // Só o admin recebe a fila; nenhuma resposta de anunciante expõe o
    // denunciante (RF31).
    reporterId: report.reporterId,
    reporterRole: report.reporterRole,
    vacancy: {
      id: report.vacancy.id,
      title: report.vacancy.title,
      situation: report.vacancy.situation,
      advertiserId: report.vacancy.advertiserId,
      advertiserName: report.vacancy.advertiser.displayName,
    },
  };
}

export class ReportService {
  constructor(
    private reports: IReportRepository,
    private responsibles: IResponsibleRepository,
    // RF35: e-mail do resultado, depois do commit do julgamento.
    private notifications: NotificationEmailDispatcher,
    // Relógio injetável: o julgamento grava a data de resolução e o
    // encerramento, e os testes podem fixar o instante.
    private now: () => Date = () => new Date(),
  ) {}

  // RF31 / RN-V7: candidato ou responsável denuncia uma vaga. Admin é
  // barrado no router; a checagem aqui também protege chamadas diretas ao
  // service.
  async createService(
    accountId: string,
    role: AccountRole,
    input: CreateReportInput,
  ): Promise<ReportResult> {
    if (
      role !== AccountRole.STUDENT &&
      role !== AccountRole.RESPONSIBLE
    ) {
      throw new AppError("Administradores não podem denunciar vagas", 403);
    }

    let reporterAdvertiserId: string | null = null;

    if (role === AccountRole.RESPONSIBLE) {
      const responsible = await this.responsibles.findById(accountId);

      if (!responsible) {
        throw new AppError("Responsável não encontrado", 404);
      }

      reporterAdvertiserId = responsible.advertiserId;
    }

    const outcome = await this.reports.create({
      vacancyId: input.vacancyId,
      reporterId: accountId,
      reporterRole: role,
      reporterAdvertiserId,
      reason: input.reason,
      description: input.description ?? null,
      now: this.now(),
    });

    if (outcome.status === "vacancy_not_found") {
      throw new AppError("Vaga não encontrada", 404);
    }

    if (outcome.status === "own_advertiser") {
      throw new AppError(
        "Você não pode denunciar uma vaga do seu anunciante",
        403,
      );
    }

    if (outcome.status === "already_reported") {
      throw new AppError("Você já denunciou esta vaga", 409);
    }

    return toReportResult(outcome.report);
  }

  // RF31: fila do administrador com as denúncias ainda abertas.
  async listQueueService(query: ReportQueueQuery): Promise<ReportQueueResult> {
    const { items, total } = await this.reports.listOpenReports(query);

    return {
      items: items.map(toQueueItem),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  // RF31 / RN-V8: julga todas as denúncias abertas da vaga.
  async judgeService(
    adminId: string,
    vacancyId: string,
    input: JudgeReportsInput,
  ): Promise<JudgeReportsResult> {
    const outcome = await this.reports.judge({
      vacancyId,
      adminId,
      decision: input.decision,
      deactivateAdvertiser: input.deactivateAdvertiser,
      now: this.now(),
    });

    if (outcome.status === "vacancy_not_found") {
      throw new AppError("Vaga não encontrada", 404);
    }

    if (outcome.status === "no_open_reports") {
      throw new AppError(
        "Não há denúncias abertas para esta vaga",
        409,
      );
    }

    await this.notifications.dispatch(outcome.notificationIds);

    return {
      vacancyId: outcome.vacancy.id,
      situation: outcome.vacancy.situation,
      resolvedReports: outcome.resolvedReports,
      advertiserActive: outcome.advertiserActive,
    };
  }
}
