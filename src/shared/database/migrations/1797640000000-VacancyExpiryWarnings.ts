import { MigrationInterface, QueryRunner } from "typeorm";

// RN-VG2 (task 22): avisos de encerramento automático, 7 dias e 1 dia antes.
// As colunas guardam QUANDO o aviso saiu; a rotina só avisa com UPDATE
// condicional (`... IS NULL`), o que a torna idempotente mesmo rodando duas
// vezes ao mesmo tempo.
export class VacancyExpiryWarnings1797640000000 implements MigrationInterface {
  name = "VacancyExpiryWarnings1797640000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "vacancies" ADD "expiry_warned_7d_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "vacancies" ADD "expiry_warned_1d_at" TIMESTAMP WITH TIME ZONE`,
    );

    // A rotina procura vagas no ar pela data de vencimento.
    await queryRunner.query(
      `CREATE INDEX "IDX_vacancies_live_expires_at" ON "vacancies" ("expires_at") WHERE "situation" IN ('aberta', 'suspensa')`,
    );

    // Valor novo no enum. Recriar o tipo em vez de ALTER TYPE ... ADD VALUE
    // mantém a migration dentro da transação e reversível, como em
    // `settings_key_enum` (task 14).
    await this.recreateNotificationType(queryRunner, [
      "application_status",
      "new_application",
      "advertiser_contact",
      "verification_result",
      "report_result",
      "vacancy_expiring",
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "notifications" WHERE "type" = 'vacancy_expiring'`,
    );
    await this.recreateNotificationType(queryRunner, [
      "application_status",
      "new_application",
      "advertiser_contact",
      "verification_result",
      "report_result",
    ]);

    await queryRunner.query(`DROP INDEX "public"."IDX_vacancies_live_expires_at"`);
    await queryRunner.query(
      `ALTER TABLE "vacancies" DROP COLUMN "expiry_warned_1d_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "vacancies" DROP COLUMN "expiry_warned_7d_at"`,
    );
  }

  private async recreateNotificationType(
    queryRunner: QueryRunner,
    values: string[],
  ): Promise<void> {
    const list = values.map((value) => `'${value}'`).join(", ");

    await queryRunner.query(
      `ALTER TYPE "public"."notification_type_enum" RENAME TO "notification_type_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."notification_type_enum" AS ENUM(${list})`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" ALTER COLUMN "type" TYPE "public"."notification_type_enum" USING "type"::text::"public"."notification_type_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."notification_type_enum_old"`);
  }
}
