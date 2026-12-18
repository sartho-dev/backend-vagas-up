import { Repository } from "typeorm";
import { Advertiser } from "../../advertiser/schema/Advertiser.schema";
import { AccountRole } from "../../auth/types/AccountRole";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import { VacancySituation } from "../../vacancy/types/VacancyEnums";
import { closeVacancyWithApplications } from "../../vacancy/repository/closeVacancy";
import {
  CreateReportData,
  CreateReportOutcome,
  IReportRepository,
  JudgeReportsData,
  JudgeReportsOutcome,
  ListOpenReportsOptions,
  ListOpenReportsResult,
} from "../interfaces/IReportRepository";
import { Report } from "../schema/Report.schema";
import {
  REPORT_SUSPENSION_THRESHOLD,
  ReportDecision,
  ReportSituation,
} from "../types/ReportEnums";

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === UNIQUE_VIOLATION
  );
}

export class ReportRepository implements IReportRepository {
  constructor(private repository: Repository<Report>) {}

  async create(data: CreateReportData): Promise<CreateReportOutcome> {
    try {
      return await this.repository.manager.transaction(async (tm) => {
        // RN-V7: trava a vaga antes de contar. Assim duas denúncias
        // simultâneas entram em fila e a terceira enxerga as duas
        // anteriores; sem o lock, duas transações poderiam contar 2 e
        // ambas inserir achando que ainda não é hora de suspender.
        const vacancy = await tm.findOne(Vacancy, {
          where: { id: data.vacancyId },
          lock: { mode: "pessimistic_write" },
        });

        // Só vaga que está ou esteve no ar é denunciável: aberta, ou suspensa
        // aguardando julgamento. Rascunho, aguardando pagamento e encerrada
        // não aparecem para o público e só poluiriam a fila do admin; 404
        // para não confirmar que o id existe.
        if (
          !vacancy ||
          (vacancy.situation !== VacancySituation.OPEN &&
            vacancy.situation !== VacancySituation.SUSPENDED)
        ) {
          return { status: "vacancy_not_found" };
        }

        // Responsável não denuncia vaga do próprio anunciante — a posse é
        // conferida dentro da transação, com a vaga já travada.
        if (
          data.reporterRole === AccountRole.RESPONSIBLE &&
          data.reporterAdvertiserId !== null &&
          vacancy.advertiserId === data.reporterAdvertiserId
        ) {
          return { status: "own_advertiser" };
        }

        // Checagem amigável; o UK é a garantia. O UK vale para sempre, não
        // só enquanto a denúncia está aberta: cada usuário denuncia uma vaga
        // uma única vez (RN-V7).
        const existing = await tm.exists(Report, {
          where: {
            vacancyId: vacancy.id,
            reporterId: data.reporterId,
          },
        });

        if (existing) {
          return { status: "already_reported" };
        }

        const report = await tm.save(
          tm.create(Report, {
            vacancyId: vacancy.id,
            reporterId: data.reporterId,
            reporterRole: data.reporterRole,
            reason: data.reason,
            description: data.description,
            situation: ReportSituation.OPEN,
          }),
        );

        const openReports = await tm.count(Report, {
          where: {
            vacancyId: vacancy.id,
            situation: ReportSituation.OPEN,
          },
        });

        // RN-V7: 3 denúncias abertas de usuários diferentes suspendem a
        // vaga. Suspensa fica fora da busca e da página pública até o
        // julgamento. Uma vaga que já não está aberta (ex.: encerrada) não
        // é ressuscitada para suspensa.
        if (
          openReports >= REPORT_SUSPENSION_THRESHOLD &&
          vacancy.situation === VacancySituation.OPEN
        ) {
          await tm.update(
            Vacancy,
            { id: vacancy.id },
            {
              situation: VacancySituation.SUSPENDED,
              updatedAt: data.now,
            },
          );
        }

        return { status: "created", report };
      });
    } catch (error) {
      // O lock da vaga já serializa as denúncias da mesma vaga; o UK fica
      // como rede contra qualquer outro caminho de escrita.
      if (isUniqueViolation(error)) {
        return { status: "already_reported" };
      }

      throw error;
    }
  }

  async listOpenReports(
    options: ListOpenReportsOptions,
  ): Promise<ListOpenReportsResult> {
    const [items, total] = await this.repository.findAndCount({
      where: { situation: ReportSituation.OPEN },
      relations: { vacancy: { advertiser: true } },
      // Mais antigas primeiro (FIFO), com `id` desempatando para a página
      // não repetir nem pular linhas criadas no mesmo instante.
      order: { createdAt: "ASC", id: "ASC" },
      skip: (options.page - 1) * options.limit,
      take: options.limit,
    });

    return { items, total };
  }

  async judge(data: JudgeReportsData): Promise<JudgeReportsOutcome> {
    return await this.repository.manager.transaction(async (tm) => {
      // Trava a vaga primeiro: é a mesma ordem de creation (RN-V7) e das
      // transições de candidatura, o que evita ciclo de espera.
      const vacancy = await tm.findOne(Vacancy, {
        where: { id: data.vacancyId },
        lock: { mode: "pessimistic_write" },
      });

      if (!vacancy) {
        return { status: "vacancy_not_found" };
      }

      const openReports = await tm.count(Report, {
        where: {
          vacancyId: vacancy.id,
          situation: ReportSituation.OPEN,
        },
      });

      // Duas pessoas julgando ao mesmo tempo: a segunda vê zero abertas
      // depois do lock da primeira e não sobrescreve a decisão.
      if (openReports === 0) {
        return { status: "no_open_reports" };
      }

      if (data.decision === ReportDecision.UPHELD) {
        await tm.update(
          Report,
          { vacancyId: vacancy.id, situation: ReportSituation.OPEN },
          {
            situation: ReportSituation.UPHELD,
            resolvedBy: data.adminId,
            resolvedAt: data.now,
          },
        );

        // RN-V8: procedente encerra a vaga. O encerramento cancela as
        // candidaturas em andamento com histórico de sistema (RN-C6/RNF07).
        await closeVacancyWithApplications(tm, vacancy, data.now);

        // RN-V8: o admin decide, no mesmo julgamento, se também desativa o
        // anunciante. Os demais efeitos da desativação (RN-VG7) pertencem
        // à task 22.
        if (data.deactivateAdvertiser) {
          await tm.update(
            Advertiser,
            { id: vacancy.advertiserId },
            { active: false },
          );
        }
      } else {
        await tm.update(
          Report,
          { vacancyId: vacancy.id, situation: ReportSituation.OPEN },
          {
            situation: ReportSituation.DISMISSED,
            resolvedBy: data.adminId,
            resolvedAt: data.now,
          },
        );

        // RN-V8: improcedente devolve a vaga para aberta — somente se ela
        // estava suspensa e ainda dentro da validade. Vaga suspensa cujo
        // prazo venceu não volta a aparecer: o vencimento diário é da task
        // 22, então aqui ela apenas permanece suspensa.
        const stillValid =
          vacancy.expiresAt === null || vacancy.expiresAt > data.now;

        if (
          vacancy.situation === VacancySituation.SUSPENDED &&
          stillValid
        ) {
          await tm.update(
            Vacancy,
            { id: vacancy.id },
            {
              situation: VacancySituation.OPEN,
              updatedAt: data.now,
            },
          );
        }
      }

      // TASK 21: a notificação do resultado da denúncia (denunciante e,
      // se for o caso, anunciante) entra NESTA transação, junto com a
      // decisão; o e-mail sai no service depois do commit. A tabela
      // `notifications` ainda não existe nesta task.
      const updatedVacancy = await tm.findOneOrFail(Vacancy, {
        where: { id: vacancy.id },
      });
      const advertiser = await tm.findOne(Advertiser, {
        where: { id: vacancy.advertiserId },
      });

      return {
        status: "judged",
        vacancy: updatedVacancy,
        resolvedReports: openReports,
        advertiserActive: advertiser?.active ?? false,
      };
    });
  }
}
