import { MigrationInterface, QueryRunner } from 'typeorm';

export class InsertDeliverySettingSingleton1764374401500
  implements MigrationInterface
{
  name = 'InsertDeliverySettingSingleton1764374401500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO delivery_settings (id, min_preparation_hours)
       VALUES ($1, $2)
       ON CONFLICT (id) DO NOTHING`,
      [1, 4],
    );
  }

  /**
   * Intentionally empty: `up()` uses `ON CONFLICT DO NOTHING`, so rows that
   * already existed are indistinguishable from rows this migration inserted.
   * Deleting by seed keys would risk removing pre-existing reference data.
   */
  public async down(_queryRunner: QueryRunner): Promise<void> {
    // No-op — see class comment above.
  }
}