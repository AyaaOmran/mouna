import type { MigrationInterface, QueryRunner } from 'typeorm';
import { PERMISSION_KEYS } from '../../modules/identity/constants/permission-keys.js';
import { SYSTEM_SETTING_SEED } from '../../modules/identity/constants/system-setting-seed.js';

export class SeedIdentityPermissionsAndSystemSettings1796002000000
  implements MigrationInterface
{
  name = 'SeedIdentityPermissionsAndSystemSettings1796002000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const key of PERMISSION_KEYS) {
      await queryRunner.query(
        `INSERT INTO permissions (key) VALUES ($1) ON CONFLICT (key) DO NOTHING`,
        [key],
      );
    }

    await queryRunner.query(
      `INSERT INTO system_settings (
         id,
         platform_name,
         currency,
         payment_deadline_minutes,
         commission_rate
       ) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [
        SYSTEM_SETTING_SEED.id,
        SYSTEM_SETTING_SEED.platform_name,
        SYSTEM_SETTING_SEED.currency,
        SYSTEM_SETTING_SEED.payment_deadline_minutes,
        SYSTEM_SETTING_SEED.commission_rate,
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM permissions WHERE key = ANY($1::varchar[])`, [
      [...PERMISSION_KEYS],
    ]);
    /**
     * Intentionally empty for `system_settings`: `up()` uses `ON CONFLICT DO NOTHING`,
     * so a row that already existed cannot be distinguished from one this migration inserted.
     */
  }
}