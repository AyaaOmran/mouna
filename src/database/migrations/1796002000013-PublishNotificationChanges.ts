import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PublishNotificationChanges1796002000013 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE FUNCTION publish_notification_change() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          PERFORM pg_catalog.pg_notify('monat_notifications_changed', NEW.user_id::text);
        ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
          PERFORM pg_catalog.pg_notify('monat_notifications_changed', NEW.user_id::text);
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER publish_notification_change
      AFTER INSERT OR UPDATE OF status ON notifications
      FOR EACH ROW EXECUTE FUNCTION publish_notification_change()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TRIGGER publish_notification_change ON notifications');
    await queryRunner.query('DROP FUNCTION publish_notification_change()');
  }
}
