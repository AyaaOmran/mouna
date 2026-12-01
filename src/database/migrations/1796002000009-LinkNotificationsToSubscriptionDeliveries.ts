import type { MigrationInterface, QueryRunner } from 'typeorm';

export class LinkNotificationsToSubscriptionDeliveries1796002000009 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE notifications ADD COLUMN subscription_delivery_id integer');
    await queryRunner.query('ALTER TABLE notifications ADD CONSTRAINT fk_notification_subscription_delivery FOREIGN KEY (subscription_delivery_id) REFERENCES subscription_deliveries(id) ON DELETE SET NULL');
    await queryRunner.query('CREATE UNIQUE INDEX uq_subscription_delivery_reminder ON notifications (subscription_delivery_id) WHERE subscription_delivery_id IS NOT NULL AND type = \'subscription_delivery_upcoming\'');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX uq_subscription_delivery_reminder');
    await queryRunner.query('ALTER TABLE notifications DROP COLUMN subscription_delivery_id');
  }
}
