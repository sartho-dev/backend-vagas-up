import { MigrationInterface, QueryRunner } from "typeorm";

// RF35: notificações do sino. O destinatário é polimórfico (candidato ou
// responsável), por isso `account_id` não tem FK — mesma decisão D1 de
// `sessions`, `application_history` e `reports`.
export class Notifications1797630000000 implements MigrationInterface {
  name = "Notifications1797630000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."notification_account_role_enum" AS ENUM('student', 'responsible', 'admin')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."notification_type_enum" AS ENUM('application_status', 'new_application', 'advertiser_contact', 'verification_result', 'report_result')`,
    );

    await queryRunner.query(
      `CREATE TABLE "notifications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "account_id" uuid NOT NULL, "account_role" "public"."notification_account_role_enum" NOT NULL, "type" "public"."notification_type_enum" NOT NULL, "text" text NOT NULL, "link" character varying(500), "read_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"))`,
    );

    // A lista do sino: as mais recentes da conta, com `id` desempatando.
    await queryRunner.query(
      `CREATE INDEX "IDX_notifications_account_created_at_id" ON "notifications" ("account_id", "account_role", "created_at", "id")`,
    );
    // A contagem de não lidas do sino.
    await queryRunner.query(
      `CREATE INDEX "IDX_notifications_account_read_at" ON "notifications" ("account_id", "account_role", "read_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_notifications_account_read_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_notifications_account_created_at_id"`,
    );
    await queryRunner.query(`DROP TABLE "notifications"`);
    await queryRunner.query(`DROP TYPE "public"."notification_type_enum"`);
    await queryRunner.query(
      `DROP TYPE "public"."notification_account_role_enum"`,
    );
  }
}
