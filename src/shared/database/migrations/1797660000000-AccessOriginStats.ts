import { MigrationInterface, QueryRunner } from "typeorm";

// RF43: contagem agregada por dia e origem. Sem coluna que identifique
// pessoa, sessão, IP ou vaga.
export class AccessOriginStats1797660000000 implements MigrationInterface {
  name = "AccessOriginStats1797660000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "access_origin_stats" ("day" date NOT NULL, "origin" character varying(30) NOT NULL, "visits" integer NOT NULL DEFAULT 0, "applications" integer NOT NULL DEFAULT 0, CONSTRAINT "PK_access_origin_stats" PRIMARY KEY ("day", "origin"), CONSTRAINT "CHK_access_origin_stats_origin" CHECK ("origin" ~ '^[a-z0-9_-]{1,30}$'), CONSTRAINT "CHK_access_origin_stats_counts" CHECK ("visits" >= 0 AND "applications" >= 0))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "access_origin_stats"`);
  }
}
