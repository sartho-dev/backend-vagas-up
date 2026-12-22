import { NotificationEmailDispatcher } from "../../notification/service/NotificationEmailDispatcher";
import {
  ExpiryWarning,
  VacancyMaintenanceRepository,
} from "./VacancyMaintenanceRepository";

export type DailyRunReport = {
  expiredClosed: number;
  inactiveAdvertiserClosed: number;
  warned7d: number;
  warned1d: number;
  failures: number;
};

const WARNINGS: ExpiryWarning[] = [7, 1];

// RN-VG2 / RN-P4 / RN-VG7 (task 22): a rotina diária. É idempotente — pode
// rodar de hora em hora, ou duas vezes no mesmo dia, sem encerrar duas vezes
// nem repetir aviso. Cada vaga é uma transação própria; o e-mail de cada
// uma sai depois do commit dela.
export class VacancyMaintenanceService {
  constructor(
    private repository: VacancyMaintenanceRepository,
    private notifications: NotificationEmailDispatcher,
    private log: (message: string, error?: unknown) => void = (message, error) =>
      console.error(message, error ?? ""),
  ) {}

  async runDaily(now: Date = new Date()): Promise<DailyRunReport> {
    const report: DailyRunReport = {
      expiredClosed: 0,
      inactiveAdvertiserClosed: 0,
      warned7d: 0,
      warned1d: 0,
      failures: 0,
    };

    // 1. RN-VG2: vencidas (60 dias após a publicação) são encerradas.
    for (const id of await this.repository.findExpiredIds(now)) {
      await this.guard(report, `encerrar vaga vencida ${id}`, async () => {
        const ids = await this.repository.closeExpired(id, now);
        if (ids === null) return;
        report.expiredClosed += 1;
        await this.notifications.dispatch(ids);
      });
    }

    // 2. RN-VG7: vagas no ar de anunciante desativado.
    for (const id of await this.repository.findLiveOfInactiveAdvertiserIds()) {
      await this.guard(report, `encerrar vaga de anunciante inativo ${id}`, async () => {
        const ids = await this.repository.closeOfInactiveAdvertiser(id, now);
        if (ids === null) return;
        report.inactiveAdvertiserClosed += 1;
        await this.notifications.dispatch(ids);
      });
    }

    // 3. RN-VG2: avisos de 7 dias e de 1 dia antes do encerramento.
    for (const warning of WARNINGS) {
      for (const id of await this.repository.findWarningIds(now, warning)) {
        await this.guard(report, `avisar vencimento (${warning}d) ${id}`, async () => {
          const ids = await this.repository.warnExpiring(id, warning, now);
          if (ids.length === 0) return;
          if (warning === 7) report.warned7d += 1;
          else report.warned1d += 1;
          await this.notifications.dispatch(ids);
        });
      }
    }

    return report;
  }

  // Uma vaga com problema não interrompe a rotina inteira: registra e segue.
  private async guard(
    report: DailyRunReport,
    label: string,
    action: () => Promise<void>,
  ): Promise<void> {
    try {
      await action();
    } catch (error) {
      report.failures += 1;
      this.log(`[rotina diária] falha ao ${label}`, error);
    }
  }
}
