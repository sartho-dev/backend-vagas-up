import { MigrationInterface, QueryRunner } from "typeorm";

export class Mobile1798000000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`CREATE TABLE vacancy_alerts (
      student_id uuid PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
      endpoint text UNIQUE NOT NULL, keys jsonb NOT NULL, filters jsonb NOT NULL,
      checked_at timestamptz(3) NOT NULL DEFAULT now()
    )`);
  }

  async down(db: QueryRunner) {
    await db.query("DROP TABLE vacancy_alerts");
  }
}
