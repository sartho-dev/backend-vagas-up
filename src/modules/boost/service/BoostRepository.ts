import { DataSource, MoreThan } from "typeorm";
import { Responsible } from "../../advertiser/schema/Responsible.schema";
import { AccountRole } from "../../auth/types/AccountRole";
import { createNotifications } from "../../notification/repository/createNotifications";
import { NotificationType } from "../../notification/types/NotificationEnums";
import { Vacancy } from "../../vacancy/schema/Vacancy.schema";
import { VacancySituation } from "../../vacancy/types/VacancyEnums";
import { VacancyBoost } from "../schema/VacancyBoost.schema";
import { BoostSituation } from "../types/BoostEnums";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ApplyPaidOutcome =
  | { status: "applied"; boost: VacancyBoost; notificationIds: string[] }
  | { status: "already_handled" }
  | { status: "not_found" };

export class BoostRepository {
  constructor(private dataSource: DataSource) {}

  async create(data: Omit<VacancyBoost, "vacancy" | "requestedByResponsible" | "createdAt" | "situation" | "paidAt" | "boostStartsAt" | "boostEndsAt">): Promise<VacancyBoost> {
    const repo = this.dataSource.getRepository(VacancyBoost);
    // `id` vem de quem chama: é o mesmo que foi ao Abacate Pay como externalId.
    await repo.insert({ ...data, situation: BoostSituation.PENDING });
    return await repo.findOneOrFail({ where: { id: data.id } });
  }

  findById(id: string): Promise<VacancyBoost | null> {
    return this.dataSource.getRepository(VacancyBoost).findOne({ where: { id } });
  }

  findByChargeId(chargeId: string): Promise<VacancyBoost | null> {
    return this.dataSource.getRepository(VacancyBoost).findOne({ where: { chargeId } });
  }

  // O PIX em aberto mais recente da vaga, se ainda não venceu.
  findOpenPending(vacancyId: string, now: Date): Promise<VacancyBoost | null> {
    return this.dataSource.getRepository(VacancyBoost).findOne({
      where: { vacancyId, situation: BoostSituation.PENDING, pixExpiresAt: MoreThan(now) },
      order: { createdAt: "DESC" },
    });
  }

  async markExpired(id: string): Promise<void> {
    await this.dataSource
      .getRepository(VacancyBoost)
      .update({ id, situation: BoostSituation.PENDING }, { situation: BoostSituation.EXPIRED });
  }

  // Aplica o pagamento: uma transação que trava o pedido e a vaga, para o
  // webhook e a consulta de status nunca somarem os dias duas vezes. O
  // destaque começa agora (ou no fim do destaque que já está valendo) e não
  // passa do fim da vaga.
  async applyPaid(boostId: string, now: Date): Promise<ApplyPaidOutcome> {
    return await this.dataSource.transaction(async (tm) => {
      const boost = await tm.findOne(VacancyBoost, {
        where: { id: boostId },
        lock: { mode: "pessimistic_write" },
      });
      if (!boost) return { status: "not_found" };
      // PIX pago depois de marcado como vencido ainda vale: o dinheiro entrou.
      if (boost.situation === BoostSituation.PAID) return { status: "already_handled" };

      const vacancy = await tm.findOne(Vacancy, {
        where: { id: boost.vacancyId },
        lock: { mode: "pessimistic_write" },
      });
      if (!vacancy) return { status: "not_found" };

      const start =
        vacancy.boostedUntil && vacancy.boostedUntil > now ? vacancy.boostedUntil : now;
      let end = new Date(start.getTime() + boost.days * DAY_MS);
      if (vacancy.expiresAt && end > vacancy.expiresAt) end = vacancy.expiresAt;
      // Vaga que saiu do ar entre o PIX e o pagamento: registra o pagamento,
      // sem destaque. O admin decide a devolução (aparece no log do pedido).
      const live = vacancy.situation === VacancySituation.OPEN && end > start;

      await tm.update(
        VacancyBoost,
        { id: boost.id },
        {
          situation: BoostSituation.PAID,
          paidAt: now,
          boostStartsAt: live ? start : null,
          boostEndsAt: live ? end : null,
        },
      );
      if (live) {
        await tm.update(Vacancy, { id: vacancy.id }, { boostedUntil: end, updatedAt: now });
      }

      const responsibles = await tm.find(Responsible, {
        where: { advertiserId: vacancy.advertiserId, active: true },
        select: { id: true },
      });
      const fim = end.toLocaleDateString("pt-BR", { timeZone: "America/Campo_Grande" });
      const texto = live
        ? `Pagamento confirmado: a vaga "${vacancy.title}" está em destaque até ${fim}.`
        : `Recebemos o pagamento do destaque da vaga "${vacancy.title}", mas ela já não está no ar. Fale com a equipe para a devolução.`;
      const notifications = await createNotifications(
        tm,
        responsibles.map((r) => ({
          accountId: r.id,
          accountRole: AccountRole.RESPONSIBLE,
          type: NotificationType.VACANCY_BOOSTED,
          text: texto,
          link: `/vagas/${vacancy.id}/candidaturas`,
        })),
        now,
      );

      const updated = await tm.findOneOrFail(VacancyBoost, { where: { id: boost.id } });
      return { status: "applied", boost: updated, notificationIds: notifications.map((n) => n.id) };
    });
  }
}
