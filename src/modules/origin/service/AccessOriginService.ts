import { businessDate } from "../../../shared/services/BusinessDate";
import { parseOrigin } from "../AccessOrigin";
import {
  AccessOriginRepository,
  OriginCounter,
  OriginSummaryRow,
} from "../repository/AccessOriginRepository";
import { AccessOriginSummaryQuery } from "../validators/AccessOriginValidator";

const DAY_MS = 24 * 60 * 60 * 1000;

export type AccessOriginSummary = {
  from: string;
  to: string;
  origins: OriginSummaryRow[];
};

// RF43: conta visitas e candidaturas por origem, sem identificar ninguém.
// Contar é acessório: uma falha aqui é registrada e engolida — nunca derruba
// a busca, a página da vaga nem a candidatura.
export class AccessOriginService {
  constructor(
    private repository: AccessOriginRepository,
    private timeZone: string,
    private now: () => Date = () => new Date(),
    private log: (message: string, error: unknown) => void = (message, error) =>
      console.error(message, error),
  ) {}

  async recordVisit(rawOrigin: unknown): Promise<void> {
    await this.record(rawOrigin, "visits");
  }

  async recordApplication(rawOrigin: unknown): Promise<void> {
    await this.record(rawOrigin, "applications");
  }

  private async record(rawOrigin: unknown, counter: OriginCounter): Promise<void> {
    const origin = parseOrigin(rawOrigin);
    if (!origin) return;

    try {
      await this.repository.increment(
        businessDate(this.now(), this.timeZone),
        origin,
        counter,
      );
    } catch (error) {
      this.log("[origem] falha ao contar acesso", error);
    }
  }

  async summaryService(query: AccessOriginSummaryQuery): Promise<AccessOriginSummary> {
    const now = this.now();
    const to = query.to ?? businessDate(now, this.timeZone);
    const from =
      query.from ?? businessDate(new Date(now.getTime() - 29 * DAY_MS), this.timeZone);

    return { from, to, origins: await this.repository.summary(from, to) };
  }
}
