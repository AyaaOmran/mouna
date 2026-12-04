import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PublishOrderStatusChanges1796002000014 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE FUNCTION publish_order_status_change() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM pg_catalog.pg_notify(
          'monat_order_status_changed',
          pg_catalog.json_build_object(
            'order_id', NEW.order_id::text,
            'status', NEW.status,
            'payment_status', orders.payment_status,
            'changed_at', NEW.changed_at
          )::text
        )
        FROM orders
        WHERE orders.id = NEW.order_id;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE CONSTRAINT TRIGGER publish_order_status_change
      AFTER INSERT ON order_status_histories
      DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW WHEN (NEW.status <> 'pending')
      EXECUTE FUNCTION publish_order_status_change()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TRIGGER publish_order_status_change ON order_status_histories');
    await queryRunner.query('DROP FUNCTION publish_order_status_change()');
  }
}
