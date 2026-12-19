import { MigrationInterface, QueryRunner } from "typeorm";

// RNF07 (task 27): a alteração de patrocínio passa a registrar quem alterou,
// como preços e configurações. Achado na verificação final de auditoria.
export class SponsorshipsUpdatedBy1797670000000 implements MigrationInterface {
  name = "SponsorshipsUpdatedBy1797670000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sponsorships" ADD "updated_by" uuid`);
    await queryRunner.query(
      `ALTER TABLE "sponsorships" ADD CONSTRAINT "FK_sponsorships_updated_by" FOREIGN KEY ("updated_by") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sponsorships" DROP CONSTRAINT "FK_sponsorships_updated_by"`,
    );
    await queryRunner.query(`ALTER TABLE "sponsorships" DROP COLUMN "updated_by"`);
  }
}
