import { MigrationInterface, QueryRunner } from "typeorm";

// RF19 / RN-C9 / RNF04: índices do mural público de candidatos.
//
// Cartões: a consulta filtra `active = true AND visibility = 'publico'` e
// ordena por `created_at DESC, id DESC`. O índice é parcial porque só essa
// fatia da tabela interessa ao mural; ocultos, só verificados e desativados
// não ocupam espaço nele.
//
// Totais por curso: a agregação parte de `formations.course_id`, que ainda
// não tinha índice. O composto leva `student_id` junto para o COUNT DISTINCT
// sair do próprio índice.
export class PublicMuralIndexes1797625500000 implements MigrationInterface {
  name = "PublicMuralIndexes1797625500000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_students_public_mural" ON "students" ("created_at" DESC, "id" DESC) WHERE "active" = true AND "visibility" = 'publico'`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_formations_course_student" ON "formations" ("course_id", "student_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_formations_course_student"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_students_public_mural"`);
  }
}
