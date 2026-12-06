import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AlignDeliverySettingsUpdatedAtDefault1796002000008
  implements MigrationInterface
{
  name = 'AlignDeliverySettingsUpdatedAtDefault1796002000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "delivery_settings" ALTER COLUMN "updated_at" SET DEFAULT now()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "delivery_settings" ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP`,
    );
  }
}