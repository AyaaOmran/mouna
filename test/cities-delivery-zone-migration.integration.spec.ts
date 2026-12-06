import { describe, expect, it } from 'vitest';
import type { DataSource, QueryRunner } from 'typeorm';

import { AddCitiesAndDeliveryZoneCityId1796002000017 } from '../project/src/database/migrations/1796002000017-AddCitiesAndDeliveryZoneCityId.js';
import { AddAddressCityId1796002000018 } from '../project/src/database/migrations/1796002000018-AddAddressCityId.js';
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

describeDatabase('AddCitiesAndDeliveryZoneCityId migration safety', () => {
  it('fails clearly and rolls back when an unmatched zone exists', async () => {
    await withIsolatedMigrationDatabase(
      'cities-unmatched',
      [],
      async (isolatedDb: DataSource) => {
        const runner: QueryRunner = isolatedDb.createQueryRunner();
        await runner.connect();
        const addressCityMigration = new AddAddressCityId1796002000018();
        const migration = new AddCitiesAndDeliveryZoneCityId1796002000017();

        try {
          // Later migrations depend on cities; reverse them before dropping cities.
          await addressCityMigration.down(runner);
          await migration.down(runner);

          const inserted = (await runner.query(
            `INSERT INTO delivery_zones (name, fee, is_active)
             VALUES ($1, $2, true)
             RETURNING id, name`,
            ['منطقة اختبار غير مطابقة', '10.00'],
          )) as Array<{ id: number; name: string }>;
          expect(inserted).toHaveLength(1);
          const orphan = inserted[0]!;

          await runner.startTransaction();
          let failedAsExpected = false;
          try {
            await migration.up(runner);
          } catch (error) {
            failedAsExpected = true;
            expect(error).toBeInstanceOf(Error);
            expect((error as Error).message).toContain(
              'unmatched zone(s) must be mapped manually',
            );
            expect((error as Error).message).toContain(`id=${orphan.id}`);
            expect((error as Error).message).toContain(orphan.name);
            await runner.rollbackTransaction();
          }
          expect(failedAsExpected).toBe(true);

          const citiesAfter = await isolatedDb.query<{ exists: boolean }[]>(
            `SELECT to_regclass('public.cities') IS NOT NULL AS exists`,
          );
          expect(citiesAfter[0]?.exists).toBe(false);

          const cityIdAfter = await isolatedDb.query<{ exists: boolean }[]>(
            `SELECT EXISTS (
               SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public'
                 AND table_name = 'delivery_zones'
                 AND column_name = 'city_id'
             ) AS exists`,
          );
          expect(cityIdAfter[0]?.exists).toBe(false);

          const orphans = await isolatedDb.query<{ id: number; name: string }[]>(
            `SELECT id, name FROM delivery_zones WHERE id = $1`,
            [orphan.id],
          );
          expect(orphans).toEqual([orphan]);
        } finally {
          if (runner.isTransactionActive) {
            await runner.rollbackTransaction();
          }
          await runner.release();
        }
      },
    );
  }, 120_000);
});
