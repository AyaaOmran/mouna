import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProductsAndBoxes1796001000000 implements MigrationInterface {
  name = 'CreateProductsAndBoxes1796001000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."product_status" AS ENUM ('draft', 'active', 'hidden')`);
    await queryRunner.query(`CREATE TYPE "public"."fulfillment_type" AS ENUM ('ready', 'made_to_order')`);
    await queryRunner.query(`CREATE TABLE "products" (
      "id" SERIAL NOT NULL,
      "grandma_id" integer NOT NULL,
      "category_id" integer NOT NULL,
      "season_id" integer,
      "name" character varying(200) NOT NULL,
      "description" text,
      "price" numeric(10,2) NOT NULL,
      "sale_unit" character varying(50) NOT NULL,
      "storage_method" character varying(500),
      "status" "public"."product_status" NOT NULL,
      "fulfillment_type" "public"."fulfillment_type" NOT NULL,
      "lead_time_days" integer,
      "stock" numeric,
      "allow_scheduling" boolean NOT NULL,
      "channel_regular" boolean NOT NULL,
      "channel_shipping" boolean NOT NULL,
      "channel_event" boolean NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "chk_product_made_to_order" CHECK ("fulfillment_type" != 'made_to_order' OR ("lead_time_days" > 0 AND "allow_scheduling" = true)),
      CONSTRAINT "PK_products" PRIMARY KEY ("id"),
      CONSTRAINT "FK_products_grandma" FOREIGN KEY ("grandma_id") REFERENCES "grandmas"("id"),
      CONSTRAINT "FK_products_category" FOREIGN KEY ("category_id") REFERENCES "categories"("id"),
      CONSTRAINT "FK_products_season" FOREIGN KEY ("season_id") REFERENCES "seasons"("id")
    )`);
    await queryRunner.query(`CREATE INDEX "idx_products_grandma_category_status" ON "products" ("grandma_id", "category_id", "status")`);
    await queryRunner.query(`CREATE TABLE "product_images" (
      "id" SERIAL NOT NULL,
      "product_id" integer NOT NULL,
      "image_url" character varying NOT NULL,
      CONSTRAINT "PK_product_images" PRIMARY KEY ("id"),
      CONSTRAINT "FK_product_images_product" FOREIGN KEY ("product_id") REFERENCES "products"("id")
    )`);
    await queryRunner.query(`CREATE TABLE "boxes" (
      "product_id" integer NOT NULL,
      "voice_message_id" integer,
      CONSTRAINT "PK_boxes" PRIMARY KEY ("product_id"),
      CONSTRAINT "FK_boxes_product" FOREIGN KEY ("product_id") REFERENCES "products"("id"),
      CONSTRAINT "FK_boxes_voice_message" FOREIGN KEY ("voice_message_id") REFERENCES "voice_messages"("id")
    )`);
    await queryRunner.query(`CREATE TABLE "box_items" (
      "id" SERIAL NOT NULL,
      "box_id" integer NOT NULL,
      "product_id" integer,
      "item_name" character varying(200),
      "quantity" numeric NOT NULL,
      CONSTRAINT "chk_box_item_reference" CHECK ("product_id" IS NOT NULL OR "item_name" IS NOT NULL),
      CONSTRAINT "chk_box_item_quantity" CHECK ("quantity" > 0),
      CONSTRAINT "PK_box_items" PRIMARY KEY ("id"),
      CONSTRAINT "FK_box_items_box" FOREIGN KEY ("box_id") REFERENCES "boxes"("product_id"),
      CONSTRAINT "FK_box_items_product" FOREIGN KEY ("product_id") REFERENCES "products"("id")
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "box_items"`);
    await queryRunner.query(`DROP TABLE "boxes"`);
    await queryRunner.query(`DROP TABLE "product_images"`);
    await queryRunner.query(`DROP INDEX "public"."idx_products_grandma_category_status"`);
    await queryRunner.query(`DROP TABLE "products"`);
    await queryRunner.query(`DROP TYPE "public"."fulfillment_type"`);
    await queryRunner.query(`DROP TYPE "public"."product_status"`);
  }
}
