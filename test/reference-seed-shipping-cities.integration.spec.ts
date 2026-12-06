import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';

import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { applyReferenceSeed } from '../project/src/database/seeds/reference-data.js';
import { ShippingCity } from '../project/src/modules/delivery/entities/shipping-city.entity.js';
import { ShippingCountry } from '../project/src/modules/delivery/entities/shipping-country.entity.js';

const LEBANON_CITIES = [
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
] as const;

const JORDAN_CITIES = [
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

describeDatabase('Reference seed shipping cities (PostgreSQL)', () => {
  let db: DataSource;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [ShippingCountry, ShippingCity],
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

  it('seeds ten Lebanon and ten Jordan shipping cities under the right countries', async () => {
    await applyReferenceSeed(db.manager);

    const lebanon = await db.query<
      Array<{ name: string; country_name: string; fee: string }>
    >(
      `SELECT c.name, sc.name AS country_name, sc.fee::text AS fee
       FROM shipping_cities c
       INNER JOIN shipping_countries sc ON sc.id = c.shipping_country_id
       WHERE sc.name = $1
       ORDER BY c.id`,
      ['لبنان'],
    );
    expect(lebanon).toHaveLength(10);
    expect(lebanon.map((row) => row.name)).toEqual([...LEBANON_CITIES]);
    expect(lebanon.every((row) => row.fee === '2250.00')).toBe(true);

    const jordan = await db.query<
      Array<{ name: string; country_name: string; fee: string }>
    >(
      `SELECT c.name, sc.name AS country_name, sc.fee::text AS fee
       FROM shipping_cities c
       INNER JOIN shipping_countries sc ON sc.id = c.shipping_country_id
       WHERE sc.name = $1
       ORDER BY c.id`,
      ['الأردن'],
    );
    expect(jordan).toHaveLength(10);
    expect(jordan.map((row) => row.name)).toEqual([...JORDAN_CITIES]);
    expect(jordan.every((row) => row.fee === '3000.00')).toBe(true);
  });

  it('does not duplicate shipping cities when the seed runs twice', async () => {
    await applyReferenceSeed(db.manager);
    await applyReferenceSeed(db.manager);

    const counts = await db.query<
      Array<{ country_name: string; count: string }>
    >(
      `SELECT sc.name AS country_name, COUNT(*)::text AS count
       FROM shipping_cities c
       INNER JOIN shipping_countries sc ON sc.id = c.shipping_country_id
       WHERE sc.name = ANY($1::text[])
       GROUP BY sc.name
       ORDER BY sc.name`,
      [['الأردن', 'لبنان']],
    );

    expect(counts).toEqual([
      { country_name: 'الأردن', count: '10' },
      { country_name: 'لبنان', count: '10' },
    ]);

    const total = await db.query<{ count: string }[]>(
      `SELECT COUNT(*)::text AS count
       FROM shipping_cities
       WHERE name = ANY($1::text[])`,
      [[...LEBANON_CITIES, ...JORDAN_CITIES]],
    );
    expect(total[0]?.count).toBe('20');
  });
});
