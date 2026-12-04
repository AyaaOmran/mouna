import type { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexOrderStatusHistoryTimeline1796002000015 implements MigrationInterface {
  // PostgreSQL builds concurrent indexes outside a transaction.
  transaction = false;

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX CONCURRENTLY idx_order_status_histories_order_changed_id
      ON order_status_histories (order_id, changed_at, id)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_order_status_histories_order_changed_id');
  }
}
