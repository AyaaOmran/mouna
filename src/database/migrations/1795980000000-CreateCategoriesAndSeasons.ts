import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCategoriesAndSeasons1795980000000 implements MigrationInterface {
  name = 'CreateCategoriesAndSeasons1795980000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."category_status" AS ENUM ('active', 'hidden')`);
    await queryRunner.query(`CREATE TABLE "categories" (
      "id" SERIAL NOT NULL,
      "name" character varying NOT NULL,
      "status" "public"."category_status" NOT NULL,
      "allows_shipping" boolean NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "UQ_categories_name" UNIQUE ("name"),
      CONSTRAINT "PK_categories" PRIMARY KEY ("id")
    )`);
    await queryRunner.query(`CREATE TABLE "seasons" (
      "id" SERIAL NOT NULL,
      "name" character varying NOT NULL,
      "start_date" date NOT NULL,
      "end_date" date NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "chk_season_dates" CHECK ("end_date" >= "start_date"),
      CONSTRAINT "PK_seasons" PRIMARY KEY ("id")
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "seasons"`);
    await queryRunner.query(`DROP TABLE "categories"`);
    await queryRunner.query(`DROP TYPE "public"."category_status"`);
  }
}
