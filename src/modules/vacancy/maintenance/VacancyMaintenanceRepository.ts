import {
  And,
  DataSource,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThan,
} from "typeorm";
import { Advertiser } from "../../advertiser/schema/Advertiser.schema";
import { Responsible } from "../../advertiser/schema/Responsible.schema";
import { AccountRole } from "../../auth/types/AccountRole";
import {
  vacancyApplicationsLink,
  vacancyExpiringText,
} from "../../notification/NotificationMessages";
import { createNotifications } from "../../notification/repository/createNotifications";
import { NotificationType } from "../../notification/types/NotificationEnums";
import { Vacancy } from "../schema/Vacancy.schema";
import { VacancySituation } from "../types/VacancyEnums";
import {
  closeVacancyWithApplications,
  LIVE_VACANCY_SITUATIONS,
} from "../repository/closeVacancy";

export type ExpiryWarning = 7 | 1;

const DAY_MS = 24 * 60 * 60 * 1000;

// RN-VG2 / RN-VG7 (task 22): leituras e escritas da rotina diária. Cada
// vaga é tratada na sua própria transação — uma falha numa vaga não desfaz
// o que já foi feito nas outras, e o lock fica curto.
//
// Todas as escritas reconferem a condição DEPOIS do lock: entre a busca dos
// candidatos e a transação, o anunciante pode ter encerrado a vaga ou outra
// execução da rotina pode ter chegado antes.
export class VacancyMaintenanceRepository {
  constructor(
    private dataSource: DataSource,
    private timeZone: string,
  ) {}

  async findExpiredIds(now: Date): Promise<string[]> {
    const rows = await this.dataSource.getRepository(Vacancy).find({
      where: {
        situation: In(LIVE_VACANCY_SITUATIONS),
        expiresAt: LessThanOrEqual(now),
      },
      select: { id: true },
      order: { expiresAt: "ASC", id: "ASC" },
    });
    return rows.map((row) => row.id);
  }

  // Devolve os ids das notificações gravadas, ou `null` se a vaga já não
  // precisava ser encerrada.
  async closeExpired(id: string, now: Date): Promise<string[] | null> {
    return await this.dataSource.transaction(async (tm) => {
      const vacancy = await tm.findOne(Vacancy, {
        where: { id },
        lock: { mode: "pessimistic_write" },
      });

      if (
        !vacancy ||
        !LIVE_VACANCY_SITUATIONS.includes(vacancy.situation) ||
        vacancy.expiresAt === null ||
        vacancy.expiresAt > now
      ) {
        return null;
      }

      return await closeVacancyWithApplications(tm, vacancy, now);
    });
  }

  // Aviso de 7 dias: vence em até 7 dias, mas não em até 1 (aí o aviso
  // devido é o de 1 dia — se a rotina ficou parada, não manda os dois).
  // Só vaga ABERTA: suspensa aguarda o julgamento da denúncia.
  async findWarningIds(now: Date, warning: ExpiryWarning): Promise<string[]> {
    const upper = new Date(now.getTime() + warning * DAY_MS);
    const lower = warning === 7 ? new Date(now.getTime() + DAY_MS) : now;
    const column = warning === 7 ? "expiryWarned7dAt" : "expiryWarned1dAt";

    const rows = await this.dataSource.getRepository(Vacancy).find({
      where: {
        situation: VacancySituation.OPEN,
        expiresAt: And(MoreThan(lower), LessThanOrEqual(upper)),
        [column]: IsNull(),
      },
      select: { id: true },
      order: { expiresAt: "ASC", id: "ASC" },
    });

    return rows.map((row) => row.id);
  }

  // UPDATE condicional = idempotência: duas execuções simultâneas disputam a
  // mesma linha, e a segunda reavalia o `IS NULL` depois do commit da
  // primeira e não afeta nada. Só quem marcou a vaga grava as notificações.
  async warnExpiring(
    id: string,
    warning: ExpiryWarning,
    now: Date,
  ): Promise<string[]> {
    const column =
      warning === 7 ? "expiry_warned_7d_at" : "expiry_warned_1d_at";

    return await this.dataSource.transaction(async (tm) => {
      const result = await tm
        .createQueryBuilder()
        .update(Vacancy)
        .set({
          [warning === 7 ? "expiryWarned7dAt" : "expiryWarned1dAt"]: now,
        })
        .where("id = :id", { id })
        .andWhere(`${column} IS NULL`)
        .andWhere("situation = :open", { open: VacancySituation.OPEN })
        .andWhere("expires_at > :now", { now })
        .execute();

      if (!result.affected) return [];

      const vacancy = await tm.findOneOrFail(Vacancy, { where: { id } });
      const responsibles = await tm.find(Responsible, {
        where: { advertiserId: vacancy.advertiserId, active: true },
        select: { id: true },
      });

      const notifications = await createNotifications(
        tm,
        responsibles.map((responsible) => ({
          accountId: responsible.id,
          accountRole: AccountRole.RESPONSIBLE,
          type: NotificationType.VACANCY_EXPIRING,
          text: vacancyExpiringText(
            vacancy.title,
            warning,
            vacancy.expiresAt as Date,
            this.timeZone,
          ),
          link: vacancyApplicationsLink(vacancy.id),
        })),
        now,
      );

      return notifications.map((notification) => notification.id);
    });
  }

  // RN-VG7, rede de segurança: vaga no ar de anunciante desativado por
  // qualquer caminho que não tenha encerrado as vagas na hora.
  async findLiveOfInactiveAdvertiserIds(): Promise<string[]> {
    const rows = await this.dataSource
      .getRepository(Vacancy)
      .createQueryBuilder("vacancy")
      .innerJoin(Advertiser, "advertiser", "advertiser.id = vacancy.advertiser_id")
      .select("vacancy.id", "id")
      .where("vacancy.situation IN (:...live)", { live: LIVE_VACANCY_SITUATIONS })
      .andWhere("advertiser.active = false")
      .orderBy("vacancy.id", "ASC")
      .getRawMany<{ id: string }>();
    return rows.map((row) => row.id);
  }

  async closeOfInactiveAdvertiser(
    id: string,
    now: Date,
  ): Promise<string[] | null> {
    return await this.dataSource.transaction(async (tm) => {
      const vacancy = await tm.findOne(Vacancy, {
        where: { id },
        lock: { mode: "pessimistic_write" },
      });

      if (!vacancy || !LIVE_VACANCY_SITUATIONS.includes(vacancy.situation)) {
        return null;
      }

      const advertiser = await tm.findOne(Advertiser, {
        where: { id: vacancy.advertiserId },
        select: { id: true, active: true },
      });

      if (!advertiser || advertiser.active) return null;

      return await closeVacancyWithApplications(tm, vacancy, now);
    });
  }
}
