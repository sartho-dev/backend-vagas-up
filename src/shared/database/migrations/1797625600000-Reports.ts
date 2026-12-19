import { MigrationInterface, QueryRunner } from "typeorm";

// RF31 / RN-V7 / RN-V8: denúncias de vagas. O denunciante é polimórfico
// (candidato ou responsável), por isso `reporter_id` não tem FK — mesma
// decisão D1 de `sessions` e `application_history`. O UK
// (vacancy_id, reporter_id) é a garantia de uma denúncia por usuário e vaga.
export class Reports1797625600000 implements MigrationInterface {
  name = "Reports1797625600000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."report_reason_enum" AS ENUM('cobra_dinheiro', 'falsa', 'ofensiva', 'outro')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."report_situation_enum" AS ENUM('aberta', 'procedente', 'improcedente')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."report_reporter_role_enum" AS ENUM('student', 'responsible', 'admin')`,
    );

    await queryRunner.query(
      `CREATE TABLE "reports" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vacancy_id" uuid NOT NULL, "reporter_id" uuid NOT NULL, "reporter_role" "public"."report_reporter_role_enum" NOT NULL, "reason" "public"."report_reason_enum" NOT NULL, "description" text, "situation" "public"."report_situation_enum" NOT NULL DEFAULT 'aberta', "resolved_by" uuid, "resolved_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_reports_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_reports_vacancy_reporter" UNIQUE ("vacancy_id", "reporter_id"))`,
    );

    // RN-V7: contar denúncias abertas de uma vaga é a consulta quente da
    // suspensão; a fila do admin lista por situação e ordem FIFO.
    await queryRunner.query(
      `CREATE INDEX "IDX_reports_vacancy_situation" ON "reports" ("vacancy_id", "situation")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_reports_situation_created_at_id" ON "reports" ("situation", "created_at", "id")`,
    );

    // RESTRICT nas duas (RNF06): vaga com denúncia é encerrada, nunca
    // apagada; admin é desativado, nunca apagado.
    await queryRunner.query(
      `ALTER TABLE "reports" ADD CONSTRAINT "FK_reports_vacancy" FOREIGN KEY ("vacancy_id") REFERENCES "vacancies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "reports" ADD CONSTRAINT "FK_reports_resolved_by" FOREIGN KEY ("resolved_by") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reports" DROP CONSTRAINT "FK_reports_resolved_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reports" DROP CONSTRAINT "FK_reports_vacancy"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_reports_situation_created_at_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_reports_vacancy_situation"`,
    );
    await queryRunner.query(`DROP TABLE "reports"`);
    await queryRunner.query(
      `DROP TYPE "public"."report_reporter_role_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."report_situation_enum"`);
    await queryRunner.query(`DROP TYPE "public"."report_reason_enum"`);
  }
}
