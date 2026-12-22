import { MigrationInterface, QueryRunner } from "typeorm";

export class Hiring1798100000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`CREATE TABLE applications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      vacancy_id uuid NOT NULL REFERENCES vacancies(id),
      student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      situation text NOT NULL DEFAULT 'em_analise' CHECK (situation IN ('em_analise','entrevista','aprovada','cancelada','rejeitada')),
      note text, history jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(vacancy_id, student_id)
    );
    CREATE INDEX applications_student ON applications(student_id);
    CREATE TABLE notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, role text NOT NULL,
      type text NOT NULL, text text NOT NULL, link text, read_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX notifications_owner ON notifications(owner_id,role,created_at DESC);
    CREATE FUNCTION finish_applications() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.situation='encerrada' AND OLD.situation <> NEW.situation THEN
        WITH changed AS (
          UPDATE applications SET situation='cancelada', note='Vaga encerrada',
            history = history || jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),
              'previousSituation',situation,'newSituation','cancelada','changedBy',null,
              'note','Vaga encerrada','changedAt',now()))
            WHERE vacancy_id=NEW.id AND situation IN ('em_analise','entrevista') RETURNING student_id
        )
        INSERT INTO notifications(owner_id,role,type,text,link)
          SELECT student_id,'student','application_status','Vaga encerrada: ' || NEW.title,'/candidaturas' FROM changed;
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER close_applications AFTER UPDATE OF situation ON vacancies
      FOR EACH ROW EXECUTE FUNCTION finish_applications()`);
  }
  async down(db: QueryRunner) {
    await db.query("DROP TRIGGER close_applications ON vacancies; DROP FUNCTION finish_applications(); DROP TABLE notifications, applications");
  }
}
