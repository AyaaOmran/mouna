import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveUnusedCustomerPermissions1796002000016 implements MigrationInterface {
  name = 'RemoveUnusedCustomerPermissions1796002000016';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM user_permissions
      WHERE permission_id IN (
        SELECT id FROM permissions
        WHERE key IN (
          'customers.view_addresses',
          'customers.view_orders_subscriptions'
        )
      )
    `);
    await queryRunner.query(`
      DELETE FROM permissions
      WHERE key IN (
        'customers.view_addresses',
        'customers.view_orders_subscriptions'
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO permissions (key) VALUES ('customers.view_addresses')
      ON CONFLICT (key) DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO permissions (key) VALUES ('customers.view_orders_subscriptions')
      ON CONFLICT (key) DO NOTHING
    `);
  }
}
