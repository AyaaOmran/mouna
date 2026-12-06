import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubscriptionPlansTable1796002000003 implements MigrationInterface {
  name = 'CreateSubscriptionPlansTable1796002000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."plan_type" AS ENUM ('weekly', 'seasonal')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."plan_availability_status" AS ENUM ('active', 'unavailable')`,
    );
    await queryRunner.query(`CREATE TABLE "subscription_plans" (
      "id" SERIAL NOT NULL,
      "grandma_id" integer NOT NULL,
      "season_id" integer,
      "box_id" integer NOT NULL,
      "plan_type" "public"."plan_type" NOT NULL,
      "name" character varying(200) NOT NULL,
      "image_url" character varying,
      "price" numeric(10,2) NOT NULL,
      "duration_days" integer NOT NULL,
      "deliveries_count" integer NOT NULL,
      "availability_status" "public"."plan_availability_status" NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "chk_subscription_plan_duration_days" CHECK ("duration_days" > 0),
      CONSTRAINT "chk_subscription_plan_deliveries_count" CHECK ("deliveries_count" > 0),
      CONSTRAINT "PK_subscription_plans" PRIMARY KEY ("id"),
      CONSTRAINT "FK_subscription_plans_grandma" FOREIGN KEY ("grandma_id") REFERENCES "grandmas"("id"),
      CONSTRAINT "FK_subscription_plans_season" FOREIGN KEY ("season_id") REFERENCES "seasons"("id"),
      CONSTRAINT "FK_subscription_plans_box" FOREIGN KEY ("box_id") REFERENCES "boxes"("product_id")
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "subscription_plans"`);
    await queryRunner.query(`DROP TYPE "public"."plan_availability_status"`);
    await queryRunner.query(`DROP TYPE "public"."plan_type"`);
  }
}