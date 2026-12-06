import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderShippingDetailShippingCityId1796002000020
  implements MigrationInterface
{
  name = 'AddOrderShippingDetailShippingCityId1796002000020';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "order_shipping_details"
      ADD COLUMN "shipping_city_id" integer
    `);

    await queryRunner.query(`
      ALTER TABLE "order_shipping_details"
      ADD CONSTRAINT "FK_order_shipping_details_shipping_city"
      FOREIGN KEY ("shipping_city_id") REFERENCES "shipping_cities"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_order_shipping_details_shipping_city_id"
      ON "order_shipping_details" ("shipping_city_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_order_shipping_details_shipping_city_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_shipping_details" DROP CONSTRAINT IF EXISTS "FK_order_shipping_details_shipping_city"`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_shipping_details" DROP COLUMN IF EXISTS "shipping_city_id"`,
    );
  }
}
