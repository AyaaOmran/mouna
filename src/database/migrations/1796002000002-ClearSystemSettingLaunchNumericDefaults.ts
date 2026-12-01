import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ClearSystemSettingLaunchNumericDefaults1796002000002
  implements MigrationInterface
{
  name = 'ClearSystemSettingLaunchNumericDefaults1796002000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "system_settings" ALTER COLUMN "payment_deadline_minutes" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_settings" ALTER COLUMN "commission_rate" DROP NOT NULL`,
    );
    await queryRunner.query(
      `UPDATE "system_settings"
       SET "payment_deadline_minutes" = NULL, "commission_rate" = NULL
       WHERE "id" = 1`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { cnt: string }[] = await queryRunner.query(
      `SELECT COUNT(*)::text AS cnt FROM "system_settings"
       WHERE "payment_deadline_minutes" IS NULL OR "commission_rate" IS NULL`,
    );
    const nullCount = Number(rows[0]?.cnt ?? 0);
    if (nullCount > 0) {
      throw new Error(
        'Cannot restore NOT NULL on system_settings.payment_deadline_minutes and commission_rate: ' +
          `${nullCount} row(s) still have NULL. Set platform-owner-approved launch values before reverting this migration.`,
      );
    }

    await queryRunner.query(
      `ALTER TABLE "system_settings" ALTER COLUMN "payment_deadline_minutes" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_settings" ALTER COLUMN "commission_rate" SET NOT NULL`,
    );
  }
}