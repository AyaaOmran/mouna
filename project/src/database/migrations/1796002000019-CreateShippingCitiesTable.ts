import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateShippingCitiesTable1796002000019
  implements MigrationInterface
{
  name = 'CreateShippingCitiesTable1796002000019';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "shipping_cities" (
        "id" SERIAL NOT NULL,
        "shipping_country_id" integer NOT NULL,
        "name" character varying(255) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        CONSTRAINT "UQ_shipping_cities_country_name" UNIQUE ("shipping_country_id", "name"),
        CONSTRAINT "PK_shipping_cities" PRIMARY KEY ("id"),
        CONSTRAINT "FK_shipping_cities_shipping_country"
          FOREIGN KEY ("shipping_country_id") REFERENCES "shipping_countries"("id")
          ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_shipping_cities_shipping_country_id"
      ON "shipping_cities" ("shipping_country_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_shipping_cities_shipping_country_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "shipping_cities"`);
  }
}
