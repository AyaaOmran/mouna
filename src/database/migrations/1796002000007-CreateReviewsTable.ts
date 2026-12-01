import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReviewsTable1796002000007 implements MigrationInterface {
  name = 'CreateReviewsTable1796002000007';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "reviews" (
      "id" SERIAL NOT NULL,
      "order_id" integer NOT NULL,
      "rating" integer NOT NULL,
      "comment" text,
      "published_at" TIMESTAMP WITH TIME ZONE NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_reviews" PRIMARY KEY ("id"),
      CONSTRAINT "UQ_reviews_order_id" UNIQUE ("order_id"),
      CONSTRAINT "CHK_reviews_rating" CHECK ("rating" BETWEEN 1 AND 5),
      CONSTRAINT "FK_reviews_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "reviews"`);
  }
}