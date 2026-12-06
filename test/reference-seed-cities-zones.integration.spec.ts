import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';

import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { applyReferenceSeed } from '../project/src/database/seeds/reference-data.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';

const EXPECTED_CITY_NAMES = [
  'دمشق',
  'ريف دمشق',
  'حلب',
  'حمص',
  'حماة',
  'اللاذقية',
  'طرطوس',
] as const;

const ORIGINAL_ZONES: Array<{ name: string; fee: string; cityName: string }> = [
  {
    name: 'دمشق - وسط المدينة (المالكي، أبو رمانة، المزة، الشعلان)',
    fee: '150.00',
    cityName: 'دمشق',
  },
  {
    name: 'دمشق - المناطق الشرقية والشمالية (برزة، ركن الدين، التجارة، القصاع)',
    fee: '200.00',
    cityName: 'دمشق',
  },
  {
    name: 'دمشق - المناطق الجنوبية (الميدان، كفرسوسة، الزاهرة)',
    fee: '200.00',
    cityName: 'دمشق',
  },
  {
    name: 'ريف دمشق القريب (جرمانا، صحنايا، قدسيا، دمر)',
    fee: '300.00',
    cityName: 'ريف دمشق',
  },
  {
    name: 'ريف دمشق البعيد (يعفور، الصبورة، التل)',
    fee: '450.00',
    cityName: 'ريف دمشق',
  },
];

const SEEDED_ZONE_NAMES = [
  ...ORIGINAL_ZONES.map((zone) => zone.name),
  'حلب - وسط المدينة (الجميلية، العزيزية، السليمانية، الفرقان)',
  'حلب - المناطق الشمالية والشرقية (الشهباء، حلب الجديدة، الأعظمية، الأشرفية)',
  'حلب - المناطق الجنوبية والغربية (صلاح الدين، الحمدانية، المشهد، الميدان)',
  'ريف حلب القريب (الباب، الأتارب، السفيرة)',
  'حمص - وسط المدينة (الحمرا، الإنشاءات، الزهراء، الغوطة)',
  'حمص - الأحياء الخارجية (الوعر، عكرمة، النزهة، كرم اللوز)',
  'ريف حمص القريب (تدمر، الرستن، تلبيسة)',
  'حماة - وسط المدينة (الحاضر، المرابط، الحوراني، الشرقية)',
  'حماة - الأحياء الخارجية (الصابونية، باب قبلي، جنوب الملعب)',
  'ريف حماة القريب (محردة، السقيلبية، سلمية)',
  'اللاذقية - وسط المدينة (الصليبة، الأمريكان، الزراعة، المشروع)',
  'اللاذقية - الأحياء الخارجية (الرمل الشمالي، الرمل الجنوبي، الشاطئ الأزرق)',
  'ريف اللاذقية القريب (جبلة، القرداحة، كسب)',
  'طرطوس - وسط المدينة (الحارة القديمة، الكورنيش، الوحدة)',
  'طرطوس - الأحياء الخارجية (الرمال، الزهراء، البساتين)',
  'ريف طرطوس القريب (بانياس، صافيتا، دريكيش)',
] as const;

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('A configured test database is required');
}

const describeDatabase = configured ? describe : describe.skip;

void dataSource;

describeDatabase('Reference seed cities and delivery zones (PostgreSQL)', () => {
  let db: DataSource;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [City, DeliveryZone],
    });
    await db.initialize();

    const [{ current_database: databaseName }] = await db.query<
      { current_database: string }[]
    >(`SELECT current_database() AS current_database`);
    expect(databaseName).toBe(process.env.DB_DATABASE);
    expect(databaseName).toMatch(/_test$/);
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    await db.destroy();
  });

  it('seeds seven cities and twenty-one zones with every seeded zone linked to a city', async () => {
    await applyReferenceSeed(db.manager);

    const cityCount = await db.query<{ count: string }[]>(
      `SELECT COUNT(*)::text AS count FROM cities WHERE name = ANY($1::text[])`,
      [EXPECTED_CITY_NAMES],
    );
    expect(cityCount[0]?.count).toBe('7');

    const zones = await db.query<
      Array<{ name: string; city_id: number; city_name: string }>
    >(
      `SELECT z.name, z.city_id, c.name AS city_name
       FROM delivery_zones z
       INNER JOIN cities c ON c.id = z.city_id
       WHERE z.name = ANY($1::text[])
       ORDER BY z.name`,
      [SEEDED_ZONE_NAMES],
    );
    expect(zones).toHaveLength(21);
    expect(zones.every((zone) => zone.city_id != null)).toBe(true);
  });

  it('keeps the five original Damascus zone names and fees mapped to the right city', async () => {
    await applyReferenceSeed(db.manager);

    for (const expected of ORIGINAL_ZONES) {
      const rows = await db.query<
        Array<{ name: string; fee: string; city_name: string }>
      >(
        `SELECT z.name, z.fee::text AS fee, c.name AS city_name
         FROM delivery_zones z
         INNER JOIN cities c ON c.id = z.city_id
         WHERE z.name = $1`,
        [expected.name],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.fee).toBe(expected.fee);
      expect(rows[0]?.city_name).toBe(expected.cityName);
    }
  });

  it('does not duplicate cities or zones when the seed runs twice', async () => {
    await applyReferenceSeed(db.manager);
    await applyReferenceSeed(db.manager);

    const cityCount = await db.query<{ count: string }[]>(
      `SELECT COUNT(*)::text AS count FROM cities WHERE name = ANY($1::text[])`,
      [EXPECTED_CITY_NAMES],
    );
    const zoneCount = await db.query<{ count: string }[]>(
      `SELECT COUNT(*)::text AS count FROM delivery_zones WHERE name = ANY($1::text[])`,
      [SEEDED_ZONE_NAMES],
    );
    expect(cityCount[0]?.count).toBe('7');
    expect(zoneCount[0]?.count).toBe('21');
  });
});
