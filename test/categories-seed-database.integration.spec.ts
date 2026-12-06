import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryFailedError } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { seedCategories } from '../project/src/modules/catalog/seed-categories.js';

const SEED_NAMES = ['طبخات', 'مونة', 'صناديق'] as const;

const APPROVED_ROWS: Array<{ name: string; status: string; allows_shipping: boolean }> = [
  { name: 'طبخات', status: 'active', allows_shipping: false },
  { name: 'مونة', status: 'active', allows_shipping: true },
  { name: 'صناديق', status: 'active', allows_shipping: true },
];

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

async function runSeed(db: DataSource): Promise<void> {
  await db.transaction(seedCategories);
}

type CategoryRow = { name: string; status: string; allows_shipping: boolean };

async function fetchSeedRows(db: DataSource): Promise<CategoryRow[]> {
  return db.query<CategoryRow[]>(
    `SELECT name, status, allows_shipping
     FROM categories
     WHERE name = ANY($1::text[])
     ORDER BY name`,
    [SEED_NAMES],
  );
}

/** Remove only the three seed-name rows when nothing references them (test isolation). */
async function deleteSeedNameRowsIfUnreferenced(db: DataSource): Promise<void> {
  try {
    await db.query(
      `DELETE FROM categories
       WHERE name = ANY($1::text[])
         AND NOT EXISTS (
           SELECT 1 FROM products p WHERE p.category_id = categories.id
         )`,
      [SEED_NAMES],
    );
  } catch (error) {
    if (error instanceof QueryFailedError) {
      throw new Error(
        `Cannot delete seed-name categories for isolation: ${error.message}`,
      );
    }
    throw error;
  }
}

describeDatabase('Category reference seed (PostgreSQL)', () => {
  let db: DataSource;
  let unrelatedCategoryId: number | undefined;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [Category],
    });
    await db.initialize();

    const [{ current_database: databaseName }] = await db.query<{ current_database: string }[]>(
      `SELECT current_database() AS current_database`,
    );
    expect(databaseName).toBe(process.env.DB_DATABASE);
    expect(databaseName).toMatch(/_test$/);
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    if (unrelatedCategoryId !== undefined) {
      await db.getRepository(Category).delete(unrelatedCategoryId);
    }
    await db.destroy();
  });

  it('targets the configured test database', async () => {
    const [{ current_database: databaseName }] = await db.query<{ current_database: string }[]>(
      `SELECT current_database() AS current_database`,
    );
    expect(databaseName).toMatch(/_test$/);
    expect(databaseName).toBe(process.env.DB_DATABASE);
  });

  it('inserts the three approved rows with exact values on a clean setup', async () => {
    await deleteSeedNameRowsIfUnreferenced(db);
    await runSeed(db);

    const rows = await fetchSeedRows(db);
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining(APPROVED_ROWS.map((row) => expect.objectContaining(row))),
    );
  });

  it('does not duplicate rows when the seed runs twice', async () => {
    await runSeed(db);
    await runSeed(db);

    const count = await db.query<{ count: string }[]>(
      `SELECT COUNT(*)::text AS count FROM categories WHERE name = ANY($1::text[])`,
      [SEED_NAMES],
    );
    expect(Number(count[0]?.count)).toBe(3);
  });

  it('preserves admin changes to status and allows_shipping on conflict', async () => {
    await deleteSeedNameRowsIfUnreferenced(db);
    await runSeed(db);

    await db.query(
      `UPDATE categories SET status = $1, allows_shipping = $2 WHERE name = $3`,
      ['hidden', false, 'مونة'],
    );

    await runSeed(db);

    const rows = await db.query<CategoryRow[]>(
      `SELECT status, allows_shipping FROM categories WHERE name = $1`,
      ['مونة'],
    );
    expect(rows).toEqual([{ status: 'hidden', allows_shipping: false }]);
  });

  it('does not delete unrelated categories', async () => {
    const unrelatedName = `categories-seed-unrelated-${Date.now()}-${process.pid}`;
    const unrelated = await db.getRepository(Category).save({
      name: unrelatedName,
      status: 'active',
      allows_shipping: true,
    });
    unrelatedCategoryId = unrelated.id;

    const beforeCount = await db.getRepository(Category).countBy({ id: unrelated.id });
    expect(beforeCount).toBe(1);

    await runSeed(db);

    const after = await db.getRepository(Category).findOneBy({ id: unrelated.id });
    expect(after).toMatchObject({
      id: unrelated.id,
      name: unrelatedName,
      status: 'active',
      allows_shipping: true,
    });
  });
});