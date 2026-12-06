import type { EntityManager } from 'typeorm';

const CITIES: Array<[string, boolean]> = [
  ['دمشق', true],
  ['ريف دمشق', true],
  ['حلب', true],
  ['حمص', true],
  ['حماة', true],
  ['اللاذقية', true],
  ['طرطوس', true],
];

/** Original Damascus zones keep historical names and fees; city is linked, not renamed. */
const DELIVERY_ZONES: Array<[string, string, boolean, string]> = [
  [
    'دمشق - وسط المدينة (المالكي، أبو رمانة، المزة، الشعلان)',
    '150.00',
    true,
    'دمشق',
  ],
  [
    'دمشق - المناطق الشرقية والشمالية (برزة، ركن الدين، التجارة، القصاع)',
    '200.00',
    true,
    'دمشق',
  ],
  ['دمشق - المناطق الجنوبية (الميدان، كفرسوسة، الزاهرة)', '200.00', true, 'دمشق'],
  ['ريف دمشق القريب (جرمانا، صحنايا، قدسيا، دمر)', '300.00', true, 'ريف دمشق'],
  ['ريف دمشق البعيد (يعفور، الصبورة، التل)', '450.00', true, 'ريف دمشق'],
  [
    'حلب - وسط المدينة (الجميلية، العزيزية، السليمانية، الفرقان)',
    '150.00',
    true,
    'حلب',
  ],
  [
    'حلب - المناطق الشمالية والشرقية (الشهباء، حلب الجديدة، الأعظمية، الأشرفية)',
    '200.00',
    true,
    'حلب',
  ],
  [
    'حلب - المناطق الجنوبية والغربية (صلاح الدين، الحمدانية، المشهد، الميدان)',
    '200.00',
    true,
    'حلب',
  ],
  ['ريف حلب القريب (الباب، الأتارب، السفيرة)', '400.00', true, 'حلب'],
  [
    'حمص - وسط المدينة (الحمرا، الإنشاءات، الزهراء، الغوطة)',
    '150.00',
    true,
    'حمص',
  ],
  [
    'حمص - الأحياء الخارجية (الوعر، عكرمة، النزهة، كرم اللوز)',
    '200.00',
    true,
    'حمص',
  ],
  ['ريف حمص القريب (تدمر، الرستن، تلبيسة)', '400.00', true, 'حمص'],
  [
    'حماة - وسط المدينة (الحاضر، المرابط، الحوراني، الشرقية)',
    '150.00',
    true,
    'حماة',
  ],
  [
    'حماة - الأحياء الخارجية (الصابونية، باب قبلي، جنوب الملعب)',
    '200.00',
    true,
    'حماة',
  ],
  ['ريف حماة القريب (محردة، السقيلبية، سلمية)', '400.00', true, 'حماة'],
  [
    'اللاذقية - وسط المدينة (الصليبة، الأمريكان، الزراعة، المشروع)',
    '150.00',
    true,
    'اللاذقية',
  ],
  [
    'اللاذقية - الأحياء الخارجية (الرمل الشمالي، الرمل الجنوبي، الشاطئ الأزرق)',
    '200.00',
    true,
    'اللاذقية',
  ],
  ['ريف اللاذقية القريب (جبلة، القرداحة، كسب)', '400.00', true, 'اللاذقية'],
  [
    'طرطوس - وسط المدينة (الحارة القديمة، الكورنيش، الوحدة)',
    '150.00',
    true,
    'طرطوس',
  ],
  [
    'طرطوس - الأحياء الخارجية (الرمال، الزهراء، البساتين)',
    '200.00',
    true,
    'طرطوس',
  ],
  ['ريف طرطوس القريب (بانياس، صافيتا، دريكيش)', '400.00', true, 'طرطوس'],
];

export async function applyReferenceSeed(manager: EntityManager): Promise<void> {
  for (const [name, isActive] of CITIES) {
    await manager.query(
      `INSERT INTO cities (name, is_active)
       VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET
         is_active = EXCLUDED.is_active`,
      [name, isActive],
    );
  }

  for (const [name, fee, isActive, cityName] of DELIVERY_ZONES) {
    await manager.query(
      `INSERT INTO delivery_zones (name, fee, is_active, city_id)
       VALUES (
         $1,
         $2,
         $3,
         (SELECT id FROM cities WHERE name = $4)
       )
       ON CONFLICT (name) DO UPDATE SET
         fee = EXCLUDED.fee,
         is_active = EXCLUDED.is_active,
         city_id = EXCLUDED.city_id`,
      [name, fee, isActive, cityName],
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

  /** Look up each country by its seeded natural key; do not change country fees. */
  const shippingCitiesByCountry: Array<[string, string[]]> = [
    [
      'لبنان',
      [
        'بيروت',
        'طرابلس',
        'صيدا',
        'صور',
        'جونية',
        'جبيل',
        'زحلة',
        'بعلبك',
        'النبطية',
        'عاليه',
      ],
    ],
    [
      'الأردن',
      [
        'عمّان',
        'إربد',
        'الزرقاء',
        'العقبة',
        'السلط',
        'مادبا',
        'الكرك',
        'جرش',
        'المفرق',
        'عجلون',
      ],
    ],
  ];

  for (const [countryName, cityNames] of shippingCitiesByCountry) {
    for (const cityName of cityNames) {
      await manager.query(
        `INSERT INTO shipping_cities (shipping_country_id, name, is_active)
         VALUES (
           (SELECT id FROM shipping_countries WHERE name = $1),
           $2,
           true
         )
         ON CONFLICT (shipping_country_id, name) DO UPDATE SET
           is_active = EXCLUDED.is_active`,
        [countryName, cityName],
      );
    }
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
