import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubscriptionsTables1796002000005 implements MigrationInterface {
  name = 'CreateSubscriptionsTables1796002000005';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."subscription_status" AS ENUM ('pending_payment', 'active', 'completed', 'cancelled')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."subscription_delivery_status" AS ENUM ('scheduled', 'preparing', 'delivered', 'cancelled')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."cancellation_request_status" AS ENUM ('pending', 'approved', 'rejected')`,
    );

    await queryRunner.query(`CREATE TABLE "subscriptions" (
      "id" SERIAL NOT NULL,
      "plan_id" integer NOT NULL,
      "customer_id" integer NOT NULL,
      "address_id" integer NOT NULL,
      "status" "public"."subscription_status" NOT NULL DEFAULT 'pending_payment',
      "start_date" date NOT NULL,
      "end_date" date,
      "payment_method_id" integer,
      "payment_deadline" TIMESTAMP WITH TIME ZONE,
      "subtotal" numeric(10,2) NOT NULL,
      "fee_amount" numeric(10,2) NOT NULL,
      "total_price" numeric(10,2) NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "chk_subscription_total_price" CHECK ("total_price" = "subtotal" + "fee_amount"),
      CONSTRAINT "PK_subscriptions" PRIMARY KEY ("id"),
      CONSTRAINT "FK_subscriptions_plan" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_subscriptions_customer" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_subscriptions_address" FOREIGN KEY ("address_id") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_subscriptions_payment_method" FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(
      `CREATE INDEX "idx_subscriptions_status_payment_deadline" ON "subscriptions" ("status", "payment_deadline")`,
    );

    await queryRunner.query(`CREATE TABLE "subscription_deliveries" (
      "id" SERIAL NOT NULL,
      "subscription_id" integer NOT NULL,
      "delivery_date" date NOT NULL,
      "status" "public"."subscription_delivery_status" NOT NULL DEFAULT 'scheduled',
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_subscription_deliveries" PRIMARY KEY ("id"),
      CONSTRAINT "FK_subscription_deliveries_subscription" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(
      `CREATE INDEX "idx_subscription_deliveries_subscription_status_delivery_date" ON "subscription_deliveries" ("subscription_id", "status", "delivery_date")`,
    );

    await queryRunner.query(`CREATE TABLE "subscription_cancellation_requests" (
      "id" SERIAL NOT NULL,
      "subscription_id" integer NOT NULL,
      "requested_at" TIMESTAMP WITH TIME ZONE NOT NULL,
      "reason" text,
      "status" "public"."cancellation_request_status" NOT NULL DEFAULT 'pending',
      "reviewed_by" integer,
      "reviewed_at" TIMESTAMP WITH TIME ZONE,
      CONSTRAINT "PK_subscription_cancellation_requests" PRIMARY KEY ("id"),
      CONSTRAINT "FK_subscription_cancellation_requests_subscription" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_subscription_cancellation_requests_reviewed_by" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "subscription_cancellation_requests"`);
    await queryRunner.query(
      `DROP INDEX "public"."idx_subscription_deliveries_subscription_status_delivery_date"`,
    );
    await queryRunner.query(`DROP TABLE "subscription_deliveries"`);
    await queryRunner.query(`DROP INDEX "public"."idx_subscriptions_status_payment_deadline"`);
    await queryRunner.query(`DROP TABLE "subscriptions"`);
    await queryRunner.query(`DROP TYPE "public"."cancellation_request_status"`);
    await queryRunner.query(`DROP TYPE "public"."subscription_delivery_status"`);
    await queryRunner.query(`DROP TYPE "public"."subscription_status"`);
  }
}