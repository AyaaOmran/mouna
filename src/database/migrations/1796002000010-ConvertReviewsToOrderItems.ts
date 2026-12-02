import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ConvertReviewsToOrderItems1796002000010 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // The owner approved discarding development order-level reviews.
    await queryRunner.query('DELETE FROM reviews');
    await queryRunner.query('ALTER TABLE reviews DROP CONSTRAINT "FK_reviews_order"');
    await queryRunner.query('ALTER TABLE reviews DROP CONSTRAINT "UQ_reviews_order_id"');
    await queryRunner.query('ALTER TABLE reviews DROP COLUMN order_id');
    await queryRunner.query('ALTER TABLE reviews ADD COLUMN order_item_id integer NOT NULL');
    await queryRunner.query('ALTER TABLE reviews ADD COLUMN product_id integer NOT NULL');
    await queryRunner.query('ALTER TABLE reviews ADD CONSTRAINT "UQ_reviews_order_item_id" UNIQUE (order_item_id)');
    await queryRunner.query('ALTER TABLE reviews ADD CONSTRAINT "FK_reviews_order_item" FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE RESTRICT');
    await queryRunner.query('ALTER TABLE reviews ADD CONSTRAINT "FK_reviews_product" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT');
    await queryRunner.query('ALTER TABLE reviews ADD CONSTRAINT "CHK_reviews_comment_length" CHECK (char_length(comment) <= 2000)');
    await queryRunner.query('CREATE INDEX "IDX_reviews_product_id" ON reviews (product_id)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count }] = await queryRunner.query('SELECT count(*)::integer AS count FROM reviews') as Array<{ count: number }>;
    if (count > 0) throw new Error('Cannot revert item reviews while review rows exist');
    await queryRunner.query('DROP INDEX "IDX_reviews_product_id"');
    await queryRunner.query('ALTER TABLE reviews DROP CONSTRAINT "CHK_reviews_comment_length"');
    await queryRunner.query('ALTER TABLE reviews DROP CONSTRAINT "FK_reviews_product"');
    await queryRunner.query('ALTER TABLE reviews DROP CONSTRAINT "FK_reviews_order_item"');
    await queryRunner.query('ALTER TABLE reviews DROP CONSTRAINT "UQ_reviews_order_item_id"');
    await queryRunner.query('ALTER TABLE reviews DROP COLUMN product_id');
    await queryRunner.query('ALTER TABLE reviews DROP COLUMN order_item_id');
    await queryRunner.query('ALTER TABLE reviews ADD COLUMN order_id integer NOT NULL');
    await queryRunner.query('ALTER TABLE reviews ADD CONSTRAINT "UQ_reviews_order_id" UNIQUE (order_id)');
    await queryRunner.query('ALTER TABLE reviews ADD CONSTRAINT "FK_reviews_order" FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT');
  }
}
