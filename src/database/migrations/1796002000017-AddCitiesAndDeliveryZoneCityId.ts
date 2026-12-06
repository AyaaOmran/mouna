import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCitiesAndDeliveryZoneCityId1796002000017
  implements MigrationInterface
{
  name = 'AddCitiesAndDeliveryZoneCityId1796002000017';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cities" (
        "id" SERIAL NOT NULL,
        "name" character varying(255) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        CONSTRAINT "UQ_cities_name" UNIQUE ("name"),
        CONSTRAINT "PK_cities" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(
      `INSERT INTO "cities" ("name", "is_active") VALUES ($1, true), ($2, true)`,
      ['دمشق', 'ريف دمشق'],
    );

    await queryRunner.query(`
      ALTER TABLE "delivery_zones"
      ADD COLUMN "city_id" integer
    `);

    await queryRunner.query(`
      ALTER TABLE "delivery_zones"
      ADD CONSTRAINT "FK_delivery_zones_city"
      FOREIGN KEY ("city_id") REFERENCES "cities"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      UPDATE "delivery_zones" AS z
      SET "city_id" = c.id
      FROM "cities" AS c
      WHERE c.name = 'دمشق' AND z.name LIKE 'دمشق%'
    `);

    await queryRunner.query(`
      UPDATE "delivery_zones" AS z
      SET "city_id" = c.id
      FROM "cities" AS c
      WHERE c.name = 'ريف دمشق' AND z.name LIKE 'ريف دمشق%'
    `);

    const unmatched = (await queryRunner.query(
      `SELECT id, name FROM "delivery_zones" WHERE "city_id" IS NULL ORDER BY id`,
    )) as Array<{ id: number; name: string }>;
    if (unmatched.length > 0) {
      const details = unmatched
        .map((zone) => `id=${zone.id} name=${JSON.stringify(zone.name)}`)
        .join('; ');
      throw new Error(
        `Cannot set delivery_zones.city_id NOT NULL: ${unmatched.length} unmatched zone(s) must be mapped manually before migration can continue: ${details}`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE "delivery_zones"
      ALTER COLUMN "city_id" SET NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_delivery_zones_city_id" ON "delivery_zones" ("city_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_delivery_zones_city_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "delivery_zones" DROP CONSTRAINT IF EXISTS "FK_delivery_zones_city"`,
    );
    await queryRunner.query(
      `ALTER TABLE "delivery_zones" DROP COLUMN IF EXISTS "city_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "cities"`);
  }
}
