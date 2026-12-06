import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAddressCityId1796002000018 implements MigrationInterface {
  name = 'AddAddressCityId1796002000018';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "addresses"
      ADD COLUMN "city_id" integer
    `);

    await queryRunner.query(`
      ALTER TABLE "addresses"
      ADD CONSTRAINT "FK_addresses_city"
      FOREIGN KEY ("city_id") REFERENCES "cities"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      UPDATE "addresses" AS a
      SET "city_id" = z."city_id"
      FROM "delivery_zones" AS z
      WHERE a."delivery_zone_id" = z."id"
    `);

    const unmatched = (await queryRunner.query(
      `SELECT id FROM "addresses" WHERE "city_id" IS NULL ORDER BY id`,
    )) as Array<{ id: number }>;
    if (unmatched.length > 0) {
      const details = unmatched.map((row) => `id=${row.id}`).join('; ');
      throw new Error(
        `Cannot set addresses.city_id NOT NULL: ${unmatched.length} unmatched address(es) must be mapped manually before migration can continue: ${details}`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE "addresses"
      ALTER COLUMN "city_id" SET NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_addresses_city_id" ON "addresses" ("city_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_addresses_city_id"`);
    await queryRunner.query(
      `ALTER TABLE "addresses" DROP CONSTRAINT IF EXISTS "FK_addresses_city"`,
    );
    await queryRunner.query(
      `ALTER TABLE "addresses" DROP COLUMN IF EXISTS "city_id"`,
    );
  }
}
