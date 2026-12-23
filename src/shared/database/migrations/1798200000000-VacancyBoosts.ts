import { MigrationInterface, QueryRunner } from "typeorm";

// Acelerar vaga (23/12/2026): toda vaga é publicada de graça, e a única
// cobrança é o destaque pago por dia, por PIX no Abacate Pay.
// - vacancies.boosted_until: até quando a vaga está em destaque;
// - vacancy_boosts: cada PIX gerado e, se pago, o período aplicado;
// - settings: `pix_key` (PIX manual por vaga) sai e entra
//   `boost_price_per_day`;
// - notificações: tipo novo `vacancy_boosted`.
// A tabela `payments` e a `vacancy_prices` ficam: guardam o histórico.
const NOTIFICATION_TYPES = [
  "application_status",
  "new_application",
  "advertiser_contact",
  "verification_result",
  "report_result",
  "vacancy_expiring",
];

export class VacancyBoosts1798200000000 implements MigrationInterface {
  name = "VacancyBoosts1798200000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "vacancies" ADD "boosted_until" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_vacancies_boosted_until" ON "vacancies" ("boosted_until") WHERE "boosted_until" IS NOT NULL`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."vacancy_boost_situation_enum" AS ENUM('pendente', 'pago', 'expirado')`,
    );
    await queryRunner.query(
      `CREATE TABLE "vacancy_boosts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vacancy_id" uuid NOT NULL, "days" integer NOT NULL, "amount_cents" integer NOT NULL, "situation" "public"."vacancy_boost_situation_enum" NOT NULL DEFAULT 'pendente', "charge_id" character varying(100) NOT NULL, "br_code" text NOT NULL, "qr_code_base64" text NOT NULL, "pix_expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "paid_at" TIMESTAMP WITH TIME ZONE, "boost_starts_at" TIMESTAMP WITH TIME ZONE, "boost_ends_at" TIMESTAMP WITH TIME ZONE, "requested_by" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_vacancy_boosts_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_vacancy_boosts_charge_id" UNIQUE ("charge_id"), CONSTRAINT "CHK_vacancy_boosts_days" CHECK ("days" BETWEEN 1 AND 30), CONSTRAINT "CHK_vacancy_boosts_amount" CHECK ("amount_cents" >= 100))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_vacancy_boosts_vacancy" ON "vacancy_boosts" ("vacancy_id", "created_at")`,
    );
    await queryRunner.query(
      `ALTER TABLE "vacancy_boosts" ADD CONSTRAINT "FK_vacancy_boosts_vacancy" FOREIGN KEY ("vacancy_id") REFERENCES "vacancies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "vacancy_boosts" ADD CONSTRAINT "FK_vacancy_boosts_requested_by" FOREIGN KEY ("requested_by") REFERENCES "responsibles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`DELETE FROM "settings" WHERE "key" = 'pix_key'`);
    await this.recreateSettingKeys(queryRunner, [
      "advertiser_community_url",
      "sponsorship_contact",
      "boost_price_per_day",
    ]);

    await this.recreateNotificationTypes(queryRunner, [...NOTIFICATION_TYPES, "vacancy_boosted"]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "notifications" WHERE "type" = 'vacancy_boosted'`);
    await this.recreateNotificationTypes(queryRunner, NOTIFICATION_TYPES);

    await queryRunner.query(`DELETE FROM "settings" WHERE "key" = 'boost_price_per_day'`);
    await this.recreateSettingKeys(queryRunner, [
      "advertiser_community_url",
      "sponsorship_contact",
      "pix_key",
    ]);

    await queryRunner.query(`ALTER TABLE "vacancy_boosts" DROP CONSTRAINT "FK_vacancy_boosts_requested_by"`);
    await queryRunner.query(`ALTER TABLE "vacancy_boosts" DROP CONSTRAINT "FK_vacancy_boosts_vacancy"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_vacancy_boosts_vacancy"`);
    await queryRunner.query(`DROP TABLE "vacancy_boosts"`);
    await queryRunner.query(`DROP TYPE "public"."vacancy_boost_situation_enum"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_vacancies_boosted_until"`);
    await queryRunner.query(`ALTER TABLE "vacancies" DROP COLUMN "boosted_until"`);
  }

  // ALTER TYPE ... ADD VALUE não roda dentro de transação nem reverte:
  // recria o tipo, como as migrations anteriores.
  private async recreateSettingKeys(queryRunner: QueryRunner, values: string[]) {
    const list = values.map((v) => `'${v}'`).join(", ");
    await queryRunner.query(`ALTER TABLE "settings" ALTER COLUMN "key" TYPE text`);
    await queryRunner.query(`DROP TYPE "public"."settings_key_enum"`);
    await queryRunner.query(`CREATE TYPE "public"."settings_key_enum" AS ENUM(${list})`);
    await queryRunner.query(
      `ALTER TABLE "settings" ALTER COLUMN "key" TYPE "public"."settings_key_enum" USING "key"::"public"."settings_key_enum"`,
    );
  }

  private async recreateNotificationTypes(queryRunner: QueryRunner, values: string[]) {
    const list = values.map((v) => `'${v}'`).join(", ");
    await queryRunner.query(
      `ALTER TYPE "public"."notification_type_enum" RENAME TO "notification_type_enum_old"`,
    );
    await queryRunner.query(`CREATE TYPE "public"."notification_type_enum" AS ENUM(${list})`);
    await queryRunner.query(
      `ALTER TABLE "notifications" ALTER COLUMN "type" TYPE "public"."notification_type_enum" USING "type"::text::"public"."notification_type_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."notification_type_enum_old"`);
  }
}
