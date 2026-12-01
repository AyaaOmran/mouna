import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePaymentTransactionsAndRefunds1796002000006
  implements MigrationInterface
{
  name = 'CreatePaymentTransactionsAndRefunds1796002000006';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."payment_transaction_status" AS ENUM ('pending', 'succeeded', 'failed')`,
    );

    await queryRunner.query(`CREATE TABLE "payment_transactions" (
      "id" SERIAL NOT NULL,
      "order_id" integer,
      "subscription_id" integer,
      "payment_method_id" integer NOT NULL,
      "gateway_reference" character varying(255),
      "amount" numeric(10,2) NOT NULL,
      "status" "public"."payment_transaction_status" NOT NULL DEFAULT 'pending',
      "failure_reason" text,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_payment_transactions" PRIMARY KEY ("id"),
      CONSTRAINT "UQ_payment_transactions_gateway_reference" UNIQUE ("gateway_reference"),
      CONSTRAINT "chk_payment_transaction_parent" CHECK (("order_id" IS NOT NULL) <> ("subscription_id" IS NOT NULL)),
      CONSTRAINT "FK_payment_transactions_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_payment_transactions_subscription" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_payment_transactions_payment_method" FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(`CREATE TABLE "refunds" (
      "id" SERIAL NOT NULL,
      "order_id" integer,
      "subscription_id" integer,
      "amount" numeric(10,2) NOT NULL,
      "reason" text NOT NULL,
      "recorded_by" integer NOT NULL,
      "recorded_at" TIMESTAMP WITH TIME ZONE NOT NULL,
      CONSTRAINT "PK_refunds" PRIMARY KEY ("id"),
      CONSTRAINT "chk_refund_parent" CHECK (("order_id" IS NOT NULL) <> ("subscription_id" IS NOT NULL)),
      CONSTRAINT "chk_refund_amount" CHECK ("amount" > 0),
      CONSTRAINT "FK_refunds_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_refunds_subscription" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_refunds_recorded_by" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "refunds"`);
    await queryRunner.query(`DROP TABLE "payment_transactions"`);
    await queryRunner.query(`DROP TYPE "public"."payment_transaction_status"`);
  }
}