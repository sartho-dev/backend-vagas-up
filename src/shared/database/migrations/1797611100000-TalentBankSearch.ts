import { MigrationInterface, QueryRunner } from "typeorm";

// RF27 (task 18): busca por palavra-chave no banco de talentos.
export class TalentBankSearch1797611100000 implements MigrationInterface {
  name = "TalentBankSearch1797611100000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Coluna GERADA, não preenchida pela aplicação — mesmo desenho de
    // `vacancies.search_vector` (task 15): não sai de sincronia com o texto,
    // e é `STORED` porque o índice GIN exige valor materializado.
    //
    // Pesos: nome (A) > cidade (B) > bio (C). Habilidades, idiomas e
    // experiências moram em tabelas 1:N e não cabem numa coluna gerada da
    // própria linha; habilidades e idiomas entram como filtros próprios.
    await queryRunner.query(
      `ALTER TABLE "students" ADD "search_vector" tsvector GENERATED ALWAYS AS (
         setweight(to_tsvector('portuguese', coalesce("name", '')), 'A') ||
         setweight(to_tsvector('portuguese', coalesce("city", '')), 'B') ||
         setweight(to_tsvector('portuguese', coalesce("bio", '')), 'C')
       ) STORED`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_students_search_vector" ON "students" USING GIN ("search_vector")`,
    );

    // RNF04: a busca só olha candidatos ativos e visíveis (RN-C9). Índice
    // parcial acompanha esse corte e os filtros de escolaridade/cidade.
    await queryRunner.query(
      `CREATE INDEX "IDX_students_talent_visible" ON "students" ("visibility", "education_level", lower("city"), "created_at" DESC) WHERE "active" = true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_students_talent_visible"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_students_search_vector"`,
    );
    await queryRunner.query(
      `ALTER TABLE "students" DROP COLUMN "search_vector"`,
    );
  }
}
