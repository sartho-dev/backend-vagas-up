import { AppError } from "../../../shared/errors/AppError";
import { IResponsibleRepository } from "../../advertiser/interfaces/IResponsibleRepository";
import { NotificationEmailDispatcher } from "../../notification/service/NotificationEmailDispatcher";
import { SettingService } from "../../pricing/service/SettingService";
import { SettingKey } from "../../pricing/types/PricingEnums";
import { IVacancyRepository } from "../../vacancy/interfaces/IVacancyRepository";
import { VacancySituation } from "../../vacancy/types/VacancyEnums";
import { IPixGateway, PixGatewayError } from "../gateway/PixGateway";
import { VacancyBoost } from "../schema/VacancyBoost.schema";
import {
  BOOST_PACKAGE_DAYS,
  BOOST_PIX_EXPIRES_IN_SECONDS,
  BoostPackageDays,
  BoostSituation,
  DEFAULT_BOOST_PACKAGE_PRICE_CENTS,
} from "../types/BoostEnums";
import { BoostChargeResult, BoostPackage, BoostStatusResult } from "../types/BoostTypes";
import { BoostRepository } from "./BoostRepository";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PACKAGE_DAYS = Math.max(...BOOST_PACKAGE_DAYS);
const PRICE_KEYS: Record<BoostPackageDays, SettingKey> = {
  7: SettingKey.BOOST_PRICE_7_DAYS,
  15: SettingKey.BOOST_PRICE_15_DAYS,
  30: SettingKey.BOOST_PRICE_30_DAYS,
};
const UNAVAILABLE = "O pagamento para acelerar vagas está indisponível no momento. Tente mais tarde.";

function toCharge(b: VacancyBoost): BoostChargeResult {
  return {
    id: b.id,
    days: b.days,
    amountCents: b.amountCents,
    situation: b.situation,
    brCode: b.brCode,
    qrCodeBase64: b.qrCodeBase64,
    pixExpiresAt: b.pixExpiresAt,
    paidAt: b.paidAt,
    boostEndsAt: b.boostEndsAt,
  };
}

// Acelerar vaga: o anunciante escolhe um pacote (7, 15 ou 30 dias), paga um PIX do
// Abacate Pay, e a vaga sobe para o topo com o selo de destaque. O pagamento
// é confirmado pelo webhook; a consulta de status confere com o Abacate Pay
// quando o webhook ainda não chegou.
export class BoostService {
  constructor(
    private boosts: BoostRepository,
    private vacancies: IVacancyRepository,
    private responsibles: IResponsibleRepository,
    private settings: SettingService,
    private gateway: IPixGateway,
    private notifications: NotificationEmailDispatcher,
    private now: () => Date = () => new Date(),
  ) {}

  async packagePriceCents(days: BoostPackageDays): Promise<number> {
    const value = await this.settings.valueOfService(PRICE_KEYS[days]);
    const cents = value === null ? NaN : Math.round(Number(value) * 100);
    return Number.isFinite(cents) && cents >= 100 ? cents : DEFAULT_BOOST_PACKAGE_PRICE_CENTS[days];
  }

  private async packages(maxDays: number): Promise<BoostPackage[]> {
    return Promise.all(
      BOOST_PACKAGE_DAYS.map(async (days) => ({
        days,
        amountCents: await this.packagePriceCents(days),
        fits: days <= maxDays,
      })),
    );
  }

  // Só a vaga aberta do próprio anunciante. Vaga de outro: 404, como no resto
  // das rotas do responsável.
  private async ownOpenVacancy(responsibleId: string, vacancyId: string) {
    const responsible = await this.responsibles.findById(responsibleId);
    if (!responsible) throw new AppError("Responsável não encontrado", 404);
    const vacancy = await this.vacancies.findOwned(vacancyId, responsible.advertiserId);
    if (!vacancy) throw new AppError("Vaga não encontrada", 404);
    return vacancy;
  }

  // O destaque não passa do fim da vaga (60 dias da publicação).
  private maxDaysFor(expiresAt: Date | null, boostedUntil: Date | null, now: Date): number {
    if (!expiresAt) return 0;
    const start = boostedUntil && boostedUntil > now ? boostedUntil : now;
    const left = Math.floor((expiresAt.getTime() - start.getTime()) / DAY_MS);
    return Math.max(0, Math.min(MAX_PACKAGE_DAYS, left));
  }

  async requestService(responsibleId: string, vacancyId: string, days: BoostPackageDays): Promise<BoostChargeResult> {
    if (!this.gateway.available) throw new AppError(UNAVAILABLE, 503);
    const vacancy = await this.ownOpenVacancy(responsibleId, vacancyId);
    if (vacancy.situation !== VacancySituation.OPEN) {
      throw new AppError("Só uma vaga no ar pode ser acelerada", 409);
    }

    const now = this.now();
    const maxDays = this.maxDaysFor(vacancy.expiresAt, vacancy.boostedUntil, now);
    if (days > maxDays) {
      throw new AppError(
        maxDays === 0
          ? "Esta vaga não tem mais dias para acelerar: ela sai do ar antes"
          : `Esta vaga sai do ar antes de o pacote de ${days} dias acabar. Escolha um pacote de até ${maxDays} ${maxDays === 1 ? "dia" : "dias"}`,
        409,
      );
    }

    const amountCents = await this.packagePriceCents(days);
    // O id do pedido vai como externalId, então ele existe antes do PIX.
    const boostId = crypto.randomUUID();

    let charge;
    try {
      charge = await this.gateway.createCharge({
        amountCents,
        description: `VagasUp: destaque de ${days} dias para a vaga ${vacancy.referenceCode}`,
        externalId: boostId,
        expiresInSeconds: BOOST_PIX_EXPIRES_IN_SECONDS,
        metadata: { boostId, vacancyId: vacancy.id },
      });
    } catch (error) {
      if (error instanceof PixGatewayError) {
        throw new AppError("Não foi possível gerar o PIX agora. Tente de novo em instantes.", 502);
      }
      throw error;
    }

    const boost = await this.boosts.create({
      id: boostId,
      vacancyId: vacancy.id,
      days,
      amountCents,
      chargeId: charge.chargeId,
      brCode: charge.brCode,
      qrCodeBase64: charge.qrCodeBase64,
      pixExpiresAt: charge.expiresAt,
      requestedBy: responsibleId,
    });
    return toCharge(boost);
  }

  async statusService(responsibleId: string, vacancyId: string): Promise<BoostStatusResult> {
    let vacancy = await this.ownOpenVacancy(responsibleId, vacancyId);
    const now = this.now();
    let pending = await this.boosts.findOpenPending(vacancy.id, now);

    // Sem webhook ainda (ou com ele fora do ar): pergunta ao Abacate Pay.
    if (pending && this.gateway.available) {
      try {
        const status = await this.gateway.checkCharge(pending.chargeId);
        if (status === "paid") {
          await this.applyPaid(pending.id);
          pending = null;
          vacancy = (await this.vacancies.findById(vacancy.id)) ?? vacancy;
        } else if (status === "expired") {
          await this.boosts.markExpired(pending.id);
          pending = null;
        }
      } catch {
        // Consulta é só um atalho; o webhook continua sendo o caminho.
      }
    }

    const maxDays = vacancy.situation === VacancySituation.OPEN
      ? this.maxDaysFor(vacancy.expiresAt, vacancy.boostedUntil, now)
      : 0;
    return {
      vacancyId: vacancy.id,
      boostedUntil: vacancy.boostedUntil,
      boosted: vacancy.boostedUntil !== null && vacancy.boostedUntil > now,
      packages: await this.packages(maxDays),
      maxDays,
      available: this.gateway.available,
      pending: pending ? toCharge(pending) : null,
    };
  }

  // Chamado pelo webhook (cobrança paga) e pela consulta de status.
  async applyPaid(boostId: string): Promise<void> {
    const outcome = await this.boosts.applyPaid(boostId, this.now());
    if (outcome.status === "applied") {
      await this.notifications.dispatch(outcome.notificationIds);
    }
  }

  async paidChargeService(chargeId: string): Promise<"applied" | "ignored"> {
    const boost = await this.boosts.findByChargeId(chargeId);
    if (!boost) return "ignored";
    if (boost.situation === BoostSituation.PAID) return "ignored";
    await this.applyPaid(boost.id);
    return "applied";
  }
}
