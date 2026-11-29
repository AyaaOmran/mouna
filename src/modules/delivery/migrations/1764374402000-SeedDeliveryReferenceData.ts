import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeedDeliveryReferenceData1764374402000
  implements MigrationInterface
{
  name = 'SeedDeliveryReferenceData1764374402000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const deliveryZones: Array<[string, string, boolean]> = [
      [
        'دمشق - وسط المدينة (المالكي، أبو رمانة، المزة، الشعلان)',
        '150.00',
        true,
      ],
      [
        'دمشق - المناطق الشرقية والشمالية (برزة، ركن الدين، التجارة، القصاع)',
        '200.00',
        true,
      ],
      ['دمشق - المناطق الجنوبية (الميدان، كفرسوسة، الزاهرة)', '200.00', true],
      ['ريف دمشق القريب (جرمانا، صحنايا، قدسيا، دمر)', '300.00', true],
      ['ريف دمشق البعيد (يعفور، الصبورة، التل)', '450.00', true],
    ];

    for (const [name, fee, isActive] of deliveryZones) {
      await queryRunner.query(
        `INSERT INTO delivery_zones (name, fee, is_active)
         VALUES ($1, $2, $3)
         ON CONFLICT (name) DO NOTHING`,
        [name, fee, isActive],
      );
    }

    const deliveryPeriods: Array<[string, string, string]> = [
      ['الفترة الصباحية', '10:00:00', '13:00:00'],
      ['فترة الظهيرة', '13:00:00', '16:00:00'],
      ['الفترة المسائية', '16:00:00', '19:00:00'],
      ['الفترة الليلية', '19:00:00', '21:30:00'],
    ];

    for (const [name, startTime, endTime] of deliveryPeriods) {
      await queryRunner.query(
        `INSERT INTO delivery_periods (name, start_time, end_time)
         VALUES ($1, $2, $3)
         ON CONFLICT (name) DO NOTHING`,
        [name, startTime, endTime],
      );
    }

    const shippingCountries: Array<[string, string, boolean]> = [
      ['لبنان', '2250.00', true],
      ['الأردن', '3000.00', true],
    ];

    for (const [name, fee, isActive] of shippingCountries) {
      await queryRunner.query(
        `INSERT INTO shipping_countries (name, fee, is_active)
         VALUES ($1, $2, $3)
         ON CONFLICT (name) DO NOTHING`,
        [name, fee, isActive],
      );
    }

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