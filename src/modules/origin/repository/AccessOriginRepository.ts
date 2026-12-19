import { DataSource } from "typeorm";

export type OriginCounter = "visits" | "applications";

export type OriginSummaryRow = {
  origin: string;
  visits: number;
  applications: number;
};

export class AccessOriginRepository {
  constructor(private dataSource: DataSource) {}

  // Upsert atômico: dois acessos simultâneos no mesmo dia e origem somam os
  // dois, sem ler-e-gravar no meio. `counter` vem de um union fechado, nunca
  // do cliente — por isso pode ir no SQL.
  async increment(day: string, origin: string, counter: OriginCounter): Promise<void> {
    const column = counter === "visits" ? "visits" : "applications";
    await this.dataSource.query(
      `INSERT INTO "access_origin_stats" ("day", "origin", "${column}")
       VALUES ($1, $2, 1)
       ON CONFLICT ("day", "origin")
       DO UPDATE SET "${column}" = "access_origin_stats"."${column}" + 1`,
      [day, origin],
    );
  }

  async summary(from: string, to: string): Promise<OriginSummaryRow[]> {
    const rows: { origin: string; visits: string; applications: string }[] =
      await this.dataSource.query(
        `SELECT "origin",
                SUM("visits")::bigint AS "visits",
                SUM("applications")::bigint AS "applications"
           FROM "access_origin_stats"
          WHERE "day" BETWEEN $1 AND $2
          GROUP BY "origin"
          ORDER BY SUM("visits") DESC, "origin" ASC`,
        [from, to],
      );
    return rows.map((row) => ({
      origin: row.origin,
      visits: Number(row.visits),
      applications: Number(row.applications),
    }));
  }
}
