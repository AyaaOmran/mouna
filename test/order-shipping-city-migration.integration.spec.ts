import { describe, expect, it } from 'vitest';
import type { DataSource, QueryRunner } from 'typeorm';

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

describeDatabase('AddOrderShippingDetailShippingCityId migration safety', () => {
  it('adds nullable shipping_city_id with FK and index and reverts cleanly', async () => {
    await withIsolatedMigrationDatabase(
      'order-shipping-city',
      [],
      async (isolatedDb: DataSource) => {
        const columns = await isolatedDb.query<
          Array<{
            column_name: string;
            is_nullable: string;
            data_type: string;
          }>
        >(
          `SELECT column_name, is_nullable, data_type
           FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'order_shipping_details'
             AND column_name = 'shipping_city_id'`,
        );
        expect(columns).toEqual([
          {
            column_name: 'shipping_city_id',
            is_nullable: 'YES',
            data_type: 'integer',
          },
        ]);

        const fks = await isolatedDb.query<Array<{ conname: string }>>(
          `SELECT c.conname
           FROM pg_constraint c
           JOIN pg_class t ON t.oid = c.conrelid
           WHERE t.relname = 'order_shipping_details' AND c.contype = 'f'`,
        );
        expect(fks.map((row) => row.conname)).toContain(
          'FK_order_shipping_details_shipping_city',
        );

        const indexes = await isolatedDb.query<Array<{ indexname: string }>>(
          `SELECT indexname FROM pg_indexes WHERE tablename = 'order_shipping_details'`,
        );
        expect(indexes.map((row) => row.indexname)).toContain(
          'idx_order_shipping_details_shipping_city_id',
        );

        const runner: QueryRunner = isolatedDb.createQueryRunner();
        await runner.connect();
        const migration = new AddOrderShippingDetailShippingCityId1796002000020();
        try {
          await migration.down(runner);
          const missing = await isolatedDb.query<
            Array<{ column_name: string }>
          >(
            `SELECT column_name
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'order_shipping_details'
               AND column_name = 'shipping_city_id'`,
          );
          expect(missing).toEqual([]);

          await migration.up(runner);
          const present = await isolatedDb.query<
            Array<{ column_name: string; is_nullable: string }>
          >(
            `SELECT column_name, is_nullable
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'order_shipping_details'
               AND column_name = 'shipping_city_id'`,
          );
          expect(present).toEqual([
            { column_name: 'shipping_city_id', is_nullable: 'YES' },
          ]);
        } finally {
          await runner.release();
        }
      },
    );
  }, 120_000);
});
