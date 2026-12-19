import { MigrationInterface, QueryRunner } from "typeorm";

// RF38: patrocínios diretos, cadastrados pelo admin.
export class Sponsorships1797650000000 implements MigrationInterface {
  name = "Sponsorships1797650000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."sponsorship_position_enum" AS ENUM('topo', 'lateral', 'rodape')`,
    );
    await queryRunner.query(
      `CREATE TABLE "sponsorships" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "sponsor" character varying(120) NOT NULL, "image_url" character varying(500) NOT NULL, "link" character varying(500) NOT NULL, "position" "public"."sponsorship_position_enum" NOT NULL, "starts_on" date NOT NULL, "ends_on" date NOT NULL, "monthly_value" numeric(10,2), "created_by" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_sponsorships_id" PRIMARY KEY ("id"), CONSTRAINT "CHK_sponsorships_period" CHECK ("ends_on" >= "starts_on"), CONSTRAINT "CHK_sponsorships_value" CHECK ("monthly_value" IS NULL OR "monthly_value" >= 0))`,
    );
    // Consulta pública: posição + período.
    await queryRunner.query(
      `CREATE INDEX "IDX_sponsorships_position_period" ON "sponsorships" ("position", "starts_on", "ends_on")`,
    );
    // RESTRICT (RNF06): admin é desativado, não apagado.
    await queryRunner.query(
      `ALTER TABLE "sponsorships" ADD CONSTRAINT "FK_sponsorships_created_by" FOREIGN KEY ("created_by") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sponsorships" DROP CONSTRAINT "FK_sponsorships_created_by"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_sponsorships_position_period"`);
    await queryRunner.query(`DROP TABLE "sponsorships"`);
    await queryRunner.query(`DROP TYPE "public"."sponsorship_position_enum"`);
  }
}
