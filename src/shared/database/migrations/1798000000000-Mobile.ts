import { MigrationInterface, QueryRunner } from "typeorm";

export class Mobile1798000000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`CREATE TABLE sponsorships (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      sponsor text NOT NULL, "imageUrl" text NOT NULL, link text NOT NULL,
      position text NOT NULL CHECK (position IN ('topo','lateral','rodape')),
      "startsOn" date NOT NULL, "endsOn" date NOT NULL CHECK ("endsOn" >= "startsOn"),
      "monthlyValue" double precision, "createdBy" uuid NOT NULL, "updatedBy" uuid,
      "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
    )`);
    await db.query(`CREATE TABLE vacancy_alerts (
      student_id uuid PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
      endpoint text UNIQUE NOT NULL, keys jsonb NOT NULL, filters jsonb NOT NULL,
      checked_at timestamptz(3) NOT NULL DEFAULT now()
    )`);
  }

  async down(db: QueryRunner) {
    await db.query("DROP TABLE vacancy_alerts");
    await db.query("DROP TABLE sponsorships");
  }
}
