import { MigrationInterface, QueryRunner } from "typeorm";

// Acelerar vaga passa de dias soltos a R$ 1,00 para pacotes de 7, 15 e 30
// dias (23/12/2026): a taxa fixa do Abacate Pay por PIX comia quase todo o
// PIX pequeno. O preço de cada pacote vira uma configuração própria, e a de
// preço por dia sai. Os pedidos antigos de `vacancy_boosts` ficam como estão.
const BASE_KEYS = ["advertiser_community_url", "sponsorship_contact"];

export class BoostPackages1798300000000 implements MigrationInterface {
  name = "BoostPackages1798300000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "settings" WHERE "key" = 'boost_price_per_day'`);
    await this.recreateSettingKeys(queryRunner, [
      ...BASE_KEYS,
      "boost_price_7_days",
      "boost_price_15_days",
      "boost_price_30_days",
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "settings" WHERE "key" IN ('boost_price_7_days', 'boost_price_15_days', 'boost_price_30_days')`,
    );
    await this.recreateSettingKeys(queryRunner, [...BASE_KEYS, "boost_price_per_day"]);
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
}
