import { MigrationInterface, QueryRunner } from "typeorm";

// RF27: contatos do banco de talentos (mensagem de interesse).
export class Contacts1797611200000 implements MigrationInterface {
  name = "Contacts1797611200000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "contacts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "advertiser_id" uuid NOT NULL, "candidate_id" uuid NOT NULL, "sent_by" uuid NOT NULL, "message" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_contacts_id" PRIMARY KEY ("id"))`,
    );

    await queryRunner.query(
      `CREATE INDEX "IDX_contacts_advertiser_id" ON "contacts" ("advertiser_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_contacts_candidate_id" ON "contacts" ("candidate_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_contacts_sent_by" ON "contacts" ("sent_by")`,
    );

    // RESTRICT em todas (RNF06): as três pontas são desativadas/anonimizadas,
    // nunca apagadas — e o contato é histórico que não pode sumir junto.
    await queryRunner.query(
      `ALTER TABLE "contacts" ADD CONSTRAINT "FK_contacts_advertiser" FOREIGN KEY ("advertiser_id") REFERENCES "advertisers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "contacts" ADD CONSTRAINT "FK_contacts_candidate" FOREIGN KEY ("candidate_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "contacts" ADD CONSTRAINT "FK_contacts_sent_by" FOREIGN KEY ("sent_by") REFERENCES "responsibles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "contacts" DROP CONSTRAINT "FK_contacts_sent_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "contacts" DROP CONSTRAINT "FK_contacts_candidate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "contacts" DROP CONSTRAINT "FK_contacts_advertiser"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_contacts_sent_by"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_contacts_candidate_id"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_contacts_advertiser_id"`);
    await queryRunner.query(`DROP TABLE "contacts"`);
  }
}
