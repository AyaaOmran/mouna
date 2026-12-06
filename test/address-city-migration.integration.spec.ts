import { describe, expect, it } from 'vitest';
import type { DataSource, QueryRunner } from 'typeorm';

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

describeDatabase('AddAddressCityId migration safety', () => {
  it('fails clearly and rolls back when an unmatched address exists', async () => {
    await withIsolatedMigrationDatabase(
      'addresses-unmatched',
      [],
      async (isolatedDb: DataSource) => {
        const runner: QueryRunner = isolatedDb.createQueryRunner();
        await runner.connect();
        const migration = new AddAddressCityId1796002000018();

        try {
          await migration.down(runner);

          const cities = (await runner.query(
            `INSERT INTO cities (name, is_active) VALUES ($1, true) RETURNING id`,
            [`مدينة اختبار ${Date.now()}`],
          )) as Array<{ id: number }>;
          const cityId = cities[0]!.id;

          const zones = (await runner.query(
            `INSERT INTO delivery_zones (name, fee, is_active, city_id)
             VALUES ($1, $2, true, $3)
             RETURNING id`,
            [`منطقة اختبار ${Date.now()}`, '10.00', cityId],
          )) as Array<{ id: number }>;
          const zoneId = zones[0]!.id;

          const users = (await runner.query(
            `INSERT INTO users (role, status, first_name, last_name, phone, password_hash)
             VALUES ('customer', 'active', $1, $2, $3, $4)
             RETURNING id`,
            ['اختبار', 'عنوان', `+9639${String(Date.now()).slice(-8)}`, 'fixture'],
          )) as Array<{ id: number }>;
          const userId = users[0]!.id;

          const inserted = (await runner.query(
            `INSERT INTO addresses (
               user_id, delivery_zone_id, city, street, phone, is_default
             ) VALUES ($1, $2, $3, $4, $5, false)
             RETURNING id`,
            [userId, zoneId, 'نص قديم من العميل', 'شارع اختبار', '+963900000000'],
          )) as Array<{ id: number }>;
          expect(inserted).toHaveLength(1);
          const orphanId = inserted[0]!.id;

          // Break the zone join so backfill leaves city_id NULL.
          await runner.query(
            `ALTER TABLE addresses DROP CONSTRAINT IF EXISTS "FK_addresses_delivery_zone"`,
          );
          await runner.query(
            `UPDATE addresses SET delivery_zone_id = $1 WHERE id = $2`,
            [zoneId + 9_000_000, orphanId],
          );

          await runner.startTransaction();
          let failedAsExpected = false;
          try {
            await migration.up(runner);
          } catch (error) {
            failedAsExpected = true;
            expect(error).toBeInstanceOf(Error);
            expect((error as Error).message).toContain(
              'unmatched address(es) must be mapped manually',
            );
            expect((error as Error).message).toContain(`id=${orphanId}`);
            await runner.rollbackTransaction();
          }
          expect(failedAsExpected).toBe(true);

          const cityIdAfter = await isolatedDb.query<{ exists: boolean }[]>(
            `SELECT EXISTS (
               SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public'
                 AND table_name = 'addresses'
                 AND column_name = 'city_id'
             ) AS exists`,
          );
          expect(cityIdAfter[0]?.exists).toBe(false);

          const rows = await isolatedDb.query<{ id: number; city: string }[]>(
            `SELECT id, city FROM addresses WHERE id = $1`,
            [orphanId],
          );
          expect(rows).toEqual([{ id: orphanId, city: 'نص قديم من العميل' }]);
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
