import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateActivityLogs1795973291476 implements MigrationInterface {
    name = 'CreateActivityLogs1795973291476'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "activity_logs" ("id" SERIAL NOT NULL, "user_id" integer NOT NULL, "action" character varying(100) NOT NULL, "entity_type" character varying(50), "entity_id" integer, "occurred_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_f25287b6140c5ba18d38776a796" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_activity_logs_occurred_at" ON "activity_logs"  ("occurred_at") `);
        await queryRunner.query(`CREATE INDEX "idx_activity_logs_entity_type" ON "activity_logs"  ("entity_type") `);
        await queryRunner.query(`CREATE INDEX "idx_activity_logs_user" ON "activity_logs"  ("user_id") `);
        await queryRunner.query(`ALTER TABLE "activity_logs" ADD CONSTRAINT "FK_d54f841fa5478e4734590d44036" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "activity_logs" DROP CONSTRAINT "FK_d54f841fa5478e4734590d44036"`);
        await queryRunner.query(`DROP INDEX "public"."idx_activity_logs_user"`);
        await queryRunner.query(`DROP INDEX "public"."idx_activity_logs_entity_type"`);
        await queryRunner.query(`DROP INDEX "public"."idx_activity_logs_occurred_at"`);
        await queryRunner.query(`DROP TABLE "activity_logs"`);
    }

}
