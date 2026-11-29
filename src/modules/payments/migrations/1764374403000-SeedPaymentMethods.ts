import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeedPaymentMethods1764374403000 implements MigrationInterface {
  name = 'SeedPaymentMethods1764374403000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const paymentMethods: Array<[string, string, boolean]> = [
      ['الدفع نقداً عند الاستلام', 'cash_on_delivery', true],
      ['الدفع الإلكتروني', 'electronic', true],
    ];

    for (const [name, type, isActive] of paymentMethods) {
      await queryRunner.query(
        `INSERT INTO payment_methods (name, type, is_active)
         VALUES ($1, $2, $3)
         ON CONFLICT (name) DO NOTHING`,
        [name, type, isActive],
      );
    }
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