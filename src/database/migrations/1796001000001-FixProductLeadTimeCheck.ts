import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FixProductLeadTimeCheck1796001000001 implements MigrationInterface {
  name = 'FixProductLeadTimeCheck1796001000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "chk_product_made_to_order"`);
    await queryRunner.query(`ALTER TABLE "products" ADD CONSTRAINT "chk_product_made_to_order" CHECK ("fulfillment_type" != 'made_to_order' OR ("lead_time_days" IS NOT NULL AND "lead_time_days" > 0 AND "allow_scheduling" = true))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "chk_product_made_to_order"`);
    await queryRunner.query(`ALTER TABLE "products" ADD CONSTRAINT "chk_product_made_to_order" CHECK ("fulfillment_type" != 'made_to_order' OR ("lead_time_days" > 0 AND "allow_scheduling" = true))`);
  }
}
