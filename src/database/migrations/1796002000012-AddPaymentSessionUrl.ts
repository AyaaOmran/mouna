import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentSessionUrl1796002000012 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE payment_transactions ADD COLUMN payment_url text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE payment_transactions DROP COLUMN payment_url');
  }
}
