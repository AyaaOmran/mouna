import { describe, expect, it } from 'vitest';
import type { DataSource, QueryRunner } from 'typeorm';

import { CreateShippingCitiesTable1796002000019 } from '../project/src/database/migrations/1796002000019-CreateShippingCitiesTable.js';
import { AddOrderShippingDetailShippingCityId1796002000020 } from '../project/src/database/migrations/1796002000020-AddOrderShippingDetailShippingCityId.js';
import {
  describeIsolatedReversibility,
  withIsolatedMigrationDatabase,
} from './helpers/isolated-migration-database.js';

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('A configured test database is required');
}

const describeDatabase = configured ? describeIsolatedReversibility : describe.skip;

describeDatabase('CreateShippingCitiesTable migration safety', () => {
  it('creates shipping_cities with unique country+name and reverts cleanly', async () => {
    await withIsolatedMigrationDatabase(
      'shipping-cities',
      [],
      async (isolatedDb: DataSource) => {
        const rows = await isolatedDb.query<
          Array<{
            column_name: string;
            data_type: string;
            column_default: string | null;
          }>
        >(
          `SELECT column_name, data_type, column_default
           FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'shipping_cities'
           ORDER BY ordinal_position`,
        );
        expect(rows.map((row) => row.column_name)).toEqual([
          'id',
          'shipping_country_id',
          'name',
          'is_active',
        ]);
        expect(
          rows.find((row) => row.column_name === 'is_active')?.column_default,
        ).toContain('true');

        const unique = await isolatedDb.query<Array<{ conname: string }>>(
          `SELECT c.conname
           FROM pg_constraint c
           JOIN pg_class t ON t.oid = c.conrelid
           WHERE t.relname = 'shipping_cities' AND c.contype = 'u'`,
        );
        expect(unique.map((row) => row.conname)).toContain(
          'UQ_shipping_cities_country_name',
        );

        const indexes = await isolatedDb.query<Array<{ indexname: string }>>(
          `SELECT indexname FROM pg_indexes WHERE tablename = 'shipping_cities'`,
        );
        expect(indexes.map((row) => row.indexname)).toContain(
          'idx_shipping_cities_shipping_country_id',
        );

        const runner: QueryRunner = isolatedDb.createQueryRunner();
        await runner.connect();
        const shippingCities = new CreateShippingCitiesTable1796002000019();
        const orderShippingCity =
          new AddOrderShippingDetailShippingCityId1796002000020();
        try {
          // Later migrations depend on shipping_cities; reverse dependents first.
          await orderShippingCity.down(runner);
          await shippingCities.down(runner);
          const missing = await isolatedDb.query<{ exists: boolean }[]>(
            `SELECT to_regclass('public.shipping_cities') IS NOT NULL AS exists`,
          );
          expect(missing[0]?.exists).toBe(false);

          await shippingCities.up(runner);
          await orderShippingCity.up(runner);
          const present = await isolatedDb.query<{ exists: boolean }[]>(
            `SELECT to_regclass('public.shipping_cities') IS NOT NULL AS exists`,
          );
          expect(present[0]?.exists).toBe(true);
        } finally {
          await runner.release();
        }
      },
    );
  }, 120_000);
});
