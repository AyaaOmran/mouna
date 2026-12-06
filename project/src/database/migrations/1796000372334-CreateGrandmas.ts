import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGrandmas1796000372334 implements MigrationInterface {
  name = 'CreateGrandmas1796000372334';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."grandma_status" AS ENUM ('pending', 'active', 'unavailable')`);
    await queryRunner.query(`CREATE TYPE "public"."voice_message_status" AS ENUM ('active', 'inactive')`);
    await queryRunner.query(`CREATE TABLE "grandmas" (
      "id" SERIAL NOT NULL,
      "name" character varying(100) NOT NULL,
      "image_url" character varying,
      "story" text,
      "bio" text,
      "admin_phone" character varying,
      "order_hours_from" TIME,
      "order_hours_to" TIME,
      "status" "public"."grandma_status" NOT NULL,
      "is_grandma_of_month" boolean NOT NULL DEFAULT false,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_grandmas" PRIMARY KEY ("id")
    )`);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_grandma_of_month" ON "grandmas" ("is_grandma_of_month") WHERE "is_grandma_of_month" = true`);
    await queryRunner.query(`CREATE TABLE "recipes" (
      "id" SERIAL NOT NULL,
      "grandma_id" integer NOT NULL,
      "title" character varying(200) NOT NULL,
      "content" text,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_recipes" PRIMARY KEY ("id"),
      CONSTRAINT "FK_recipes_grandma" FOREIGN KEY ("grandma_id") REFERENCES "grandmas"("id")
    )`);
    await queryRunner.query(`CREATE TABLE "voice_messages" (
      "id" SERIAL NOT NULL,
      "uuid" uuid NOT NULL,
      "grandma_id" integer NOT NULL,
      "audio_url" character varying NOT NULL,
      "title" character varying(200),
      "status" "public"."voice_message_status" NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_voice_messages" PRIMARY KEY ("id"),
      CONSTRAINT "UQ_voice_messages_uuid" UNIQUE ("uuid"),
      CONSTRAINT "FK_voice_messages_grandma" FOREIGN KEY ("grandma_id") REFERENCES "grandmas"("id")
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "voice_messages"`);
    await queryRunner.query(`DROP TABLE "recipes"`);
    await queryRunner.query(`DROP INDEX "public"."uq_grandma_of_month"`);
    await queryRunner.query(`DROP TABLE "grandmas"`);
    await queryRunner.query(`DROP TYPE "public"."voice_message_status"`);
    await queryRunner.query(`DROP TYPE "public"."grandma_status"`);
  }
}
