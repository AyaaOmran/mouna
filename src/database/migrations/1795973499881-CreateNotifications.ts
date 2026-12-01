import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateNotifications1795973499881 implements MigrationInterface {
    name = 'CreateNotifications1795973499881'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."notification_type" AS ENUM('order_status_changed', 'payment_requested', 'order_rejected', 'subscription_delivery_upcoming', 'subscription_activated', 'subscription_ended')`);
        await queryRunner.query(`CREATE TYPE "public"."notification_status" AS ENUM('unread', 'read')`);
        await queryRunner.query(`CREATE TABLE "notifications" ("id" SERIAL NOT NULL, "user_id" integer NOT NULL, "type" "public"."notification_type" NOT NULL, "message" text NOT NULL, "status" "public"."notification_status" NOT NULL DEFAULT 'unread', "order_id" integer, "subscription_id" integer, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_notifications_user_status_created" ON "notifications"  ("user_id", "status", "created_at") `);
        await queryRunner.query(`ALTER TABLE "notifications" ADD CONSTRAINT "FK_9a8a82462cab47c73d25f49261f" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_9a8a82462cab47c73d25f49261f"`);
        await queryRunner.query(`DROP INDEX "public"."idx_notifications_user_status_created"`);
        await queryRunner.query(`DROP TABLE "notifications"`);
        await queryRunner.query(`DROP TYPE "public"."notification_status"`);
        await queryRunner.query(`DROP TYPE "public"."notification_type"`);
    }

}
