import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOrdersTables1796002000004 implements MigrationInterface {
  name = 'CreateOrdersTables1796002000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."order_type" AS ENUM ('regular', 'shipping', 'event')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."order_status" AS ENUM ('pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."order_payment_status" AS ENUM ('unpaid', 'paid', 'refunded')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."event_type" AS ENUM ('wedding', 'engagement', 'graduation', 'birthday', 'gathering', 'company_event', 'other')`,
    );

    await queryRunner.query(`CREATE TABLE "orders" (
      "id" SERIAL NOT NULL,
      "customer_id" integer NOT NULL,
      "grandma_id" integer NOT NULL,
      "order_type" "public"."order_type" NOT NULL,
      "is_scheduled" boolean NOT NULL DEFAULT false,
      "is_gift" boolean NOT NULL DEFAULT false,
      "status" "public"."order_status" NOT NULL DEFAULT 'pending',
      "payment_status" "public"."order_payment_status" NOT NULL DEFAULT 'unpaid',
      "payment_method_id" integer,
      "address_id" integer,
      "delivery_date" date,
      "delivery_period_id" integer,
      "prepare_start_date" date,
      "subtotal" numeric(10,2) NOT NULL,
      "fee_amount" numeric(10,2) NOT NULL,
      "total_amount" numeric(10,2) NOT NULL,
      "customer_notes" text,
      "delivery_responsible_note" text,
      "cancel_reason" text,
      "inventory_held" boolean NOT NULL DEFAULT false,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "chk_order_total_amount" CHECK ("total_amount" = "subtotal" + "fee_amount"),
      CONSTRAINT "PK_orders" PRIMARY KEY ("id"),
      CONSTRAINT "FK_orders_customer" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_orders_grandma" FOREIGN KEY ("grandma_id") REFERENCES "grandmas"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_orders_payment_method" FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_orders_address" FOREIGN KEY ("address_id") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
      CONSTRAINT "FK_orders_delivery_period" FOREIGN KEY ("delivery_period_id") REFERENCES "delivery_periods"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(
      `CREATE INDEX "idx_orders_inventory_held_status" ON "orders" ("inventory_held", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_orders_customer_status_created" ON "orders" ("customer_id", "status", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_orders_grandma_status_delivery" ON "orders" ("grandma_id", "status", "delivery_date")`,
    );

    await queryRunner.query(`CREATE TABLE "order_items" (
      "id" SERIAL NOT NULL,
      "order_id" integer NOT NULL,
      "product_id" integer NOT NULL,
      "product_name" character varying(200) NOT NULL,
      "quantity" numeric NOT NULL,
      "unit_price" numeric(10,2) NOT NULL,
      CONSTRAINT "chk_order_item_quantity" CHECK ("quantity" > 0),
      CONSTRAINT "PK_order_items" PRIMARY KEY ("id"),
      CONSTRAINT "FK_order_items_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_order_items_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(`CREATE TABLE "order_shipping_details" (
      "order_id" integer NOT NULL,
      "shipping_country_id" integer NOT NULL,
      "recipient_city" character varying(255) NOT NULL,
      "recipient_name" character varying(255) NOT NULL,
      "recipient_phone" character varying(20) NOT NULL,
      "recipient_address" text NOT NULL,
      "preferred_send_date" date,
      "shipping_notes" text,
      "shipping_company_name" character varying(100),
      "tracking_number" character varying(100),
      CONSTRAINT "PK_order_shipping_details" PRIMARY KEY ("order_id"),
      CONSTRAINT "FK_order_shipping_details_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_order_shipping_details_country" FOREIGN KEY ("shipping_country_id") REFERENCES "shipping_countries"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(`CREATE TABLE "order_event_details" (
      "order_id" integer NOT NULL,
      "event_type" "public"."event_type" NOT NULL,
      "event_date" date NOT NULL,
      "event_time" time NOT NULL,
      "guests_count" integer NOT NULL,
      "delivery_zone_id" integer NOT NULL,
      "event_address" text NOT NULL,
      "contact_phone" character varying(20) NOT NULL,
      "special_notes" text,
      CONSTRAINT "chk_order_event_guests_count" CHECK ("guests_count" > 0),
      CONSTRAINT "PK_order_event_details" PRIMARY KEY ("order_id"),
      CONSTRAINT "FK_order_event_details_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_order_event_details_zone" FOREIGN KEY ("delivery_zone_id") REFERENCES "delivery_zones"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(`CREATE TABLE "order_gift_details" (
      "order_id" integer NOT NULL,
      "recipient_name" character varying(255),
      "recipient_phone" character varying(20),
      "recipient_delivery_zone_id" integer,
      "recipient_address" text,
      "wrapping_type" character varying(255) NOT NULL,
      "card_message" text,
      "sender_name" character varying(255),
      "hide_sender" boolean NOT NULL,
      CONSTRAINT "PK_order_gift_details" PRIMARY KEY ("order_id"),
      CONSTRAINT "FK_order_gift_details_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_order_gift_details_zone" FOREIGN KEY ("recipient_delivery_zone_id") REFERENCES "delivery_zones"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);

    await queryRunner.query(`CREATE TABLE "order_status_histories" (
      "id" SERIAL NOT NULL,
      "order_id" integer NOT NULL,
      "status" "public"."order_status" NOT NULL,
      "changed_by" integer,
      "changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "note" text,
      CONSTRAINT "PK_order_status_histories" PRIMARY KEY ("id"),
      CONSTRAINT "FK_order_status_histories_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
      CONSTRAINT "FK_order_status_histories_changed_by" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "order_status_histories"`);
    await queryRunner.query(`DROP TABLE "order_gift_details"`);
    await queryRunner.query(`DROP TABLE "order_event_details"`);
    await queryRunner.query(`DROP TABLE "order_shipping_details"`);
    await queryRunner.query(`DROP TABLE "order_items"`);
    await queryRunner.query(`DROP INDEX "public"."idx_orders_grandma_status_delivery"`);
    await queryRunner.query(`DROP INDEX "public"."idx_orders_customer_status_created"`);
    await queryRunner.query(`DROP INDEX "public"."idx_orders_inventory_held_status"`);
    await queryRunner.query(`DROP TABLE "orders"`);
    await queryRunner.query(`DROP TYPE "public"."event_type"`);
    await queryRunner.query(`DROP TYPE "public"."order_payment_status"`);
    await queryRunner.query(`DROP TYPE "public"."order_status"`);
    await queryRunner.query(`DROP TYPE "public"."order_type"`);
  }
}