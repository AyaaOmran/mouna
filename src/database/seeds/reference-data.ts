import type { EntityManager } from 'typeorm';

export async function applyReferenceSeed(manager: EntityManager): Promise<void> {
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
    await manager.query(
      `INSERT INTO delivery_zones (name, fee, is_active)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO UPDATE SET
         fee = EXCLUDED.fee,
         is_active = EXCLUDED.is_active`,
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
    await manager.query(
      `INSERT INTO delivery_periods (name, start_time, end_time)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO UPDATE SET
         start_time = EXCLUDED.start_time,
         end_time = EXCLUDED.end_time`,
      [name, startTime, endTime],
    );
  }

  const shippingCountries: Array<[string, string, boolean]> = [
    ['لبنان', '2250.00', true],
    ['الأردن', '3000.00', true],
  ];

  for (const [name, fee, isActive] of shippingCountries) {
    await manager.query(
      `INSERT INTO shipping_countries (name, fee, is_active)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO UPDATE SET
         fee = EXCLUDED.fee,
         is_active = EXCLUDED.is_active`,
      [name, fee, isActive],
    );
  }

  const paymentMethods: Array<[string, string, boolean]> = [
    ['الدفع نقداً عند الاستلام', 'cash_on_delivery', true],
    ['الدفع الإلكتروني', 'electronic', true],
  ];

  for (const [name, type, isActive] of paymentMethods) {
    await manager.query(
      `INSERT INTO payment_methods (name, type, is_active)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO UPDATE SET
         type = EXCLUDED.type,
         is_active = EXCLUDED.is_active`,
      [name, type, isActive],
    );
  }
}