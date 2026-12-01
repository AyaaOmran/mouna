import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAddressesTable1796002000001 implements MigrationInterface {
  name = 'CreateAddressesTable1796002000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "addresses" (
      "id" SERIAL NOT NULL,
      "user_id" integer NOT NULL,
      "delivery_zone_id" integer NOT NULL,
      "city" character varying(255) NOT NULL,
      "street" character varying(255) NOT NULL,
      "access_details" text,
      "phone" character varying(20) NOT NULL,
      "is_default" boolean NOT NULL DEFAULT false,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "deleted_at" TIMESTAMP WITH TIME ZONE,
      CONSTRAINT "PK_addresses" PRIMARY KEY ("id"),
      CONSTRAINT "FK_addresses_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_addresses_delivery_zone" FOREIGN KEY ("delivery_zone_id") REFERENCES "delivery_zones"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_user_default_address" ON "addresses" ("user_id") WHERE "is_default" = true AND "deleted_at" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_addresses_active_by_user" ON "addresses" ("user_id") WHERE "deleted_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_addresses_active_by_user"`);
    await queryRunner.query(`DROP INDEX "public"."uq_user_default_address"`);
    await queryRunner.query(`DROP TABLE "addresses"`);
  }
}