import { MigrationInterface, QueryRunner } from "typeorm";

// RF15–RF17, RF26, RNF07: candidaturas e histórico de mudanças de situação.
export class Applications1797605164016 implements MigrationInterface {
  name = "Applications1797605164016";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."application_situation_enum" AS ENUM('em_analise', 'entrevista', 'aprovada', 'rejeitada', 'cancelada')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."application_history_changed_by_role_enum" AS ENUM('student', 'responsible', 'admin')`,
    );

    await queryRunner.query(
      `CREATE TABLE "applications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vacancy_id" uuid NOT NULL, "student_id" uuid NOT NULL, "situation" "public"."application_situation_enum" NOT NULL DEFAULT 'em_analise', "note" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_applications_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_applications_vacancy_student" UNIQUE ("vacancy_id", "student_id"))`,
    );

    // RN-C5: o UK do par é a garantia contra duas candidaturas simultâneas.
    // (O índice UNIQUE criado pela constraint já cobre buscas por vacancy_id;
    // o índice por student_id cobre "minhas candidaturas" e o composto por
    // (vacancy_id, situation) cobre a contagem de aprovadas da RN-C7.)
    await queryRunner.query(
      `CREATE INDEX "IDX_applications_student_id" ON "applications" ("student_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_applications_vacancy_situation" ON "applications" ("vacancy_id", "situation")`,
    );

    // RESTRICT nas duas (RNF06): vaga com candidatura só é encerrada, e
    // candidato é anonimizado, nunca apagado.
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "FK_applications_vacancy" FOREIGN KEY ("vacancy_id") REFERENCES "vacancies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "FK_applications_student" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "application_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "application_id" uuid NOT NULL, "previous_situation" "public"."application_situation_enum" NOT NULL, "new_situation" "public"."application_situation_enum" NOT NULL, "changed_by" uuid, "changed_by_role" "public"."application_history_changed_by_role_enum", "note" text, "changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_application_history_id" PRIMARY KEY ("id"), CONSTRAINT "CHK_application_history_actor_pair" CHECK (("changed_by" IS NULL) = ("changed_by_role" IS NULL)))`,
    );

    await queryRunner.query(
      `CREATE INDEX "IDX_application_history_application_id" ON "application_history" ("application_id")`,
    );

    // RNF07: histórico é trilha de auditoria; RESTRICT impede sumir com a
    // candidatura e levar o rastro junto.
    await queryRunner.query(
      `ALTER TABLE "application_history" ADD CONSTRAINT "FK_application_history_application" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );

    // `changed_by` é polimórfico (student/responsible) pela decisão D1, sem
    // tabela única de usuários — por isso não há FK aqui, só o par
    // (changed_by, changed_by_role), ambos nulos quando quem age é o sistema.
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "application_history" DROP CONSTRAINT "FK_application_history_application"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_application_history_application_id"`,
    );
    await queryRunner.query(`DROP TABLE "application_history"`);

    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_applications_student"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_applications_vacancy"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_applications_vacancy_situation"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_applications_student_id"`,
    );
    await queryRunner.query(`DROP TABLE "applications"`);

    await queryRunner.query(
      `DROP TYPE "public"."application_history_changed_by_role_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."application_situation_enum"`,
    );
  }
}
