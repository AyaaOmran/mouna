import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { seedArabicDevelopmentData } from '../project/src/database/seeds/arabic-development-data.js';
import { seedCategories } from '../project/src/modules/catalog/seed-categories.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../project');
const seedScript = path.join(
  projectRoot,
  'src/database/seeds/run-arabic-development-seed.ts',
);
const configured = process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) && Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('A configured test database is required');
const describeDatabase = configured ? describe : describe.skip;
const runScript = (nodeEnv: string, database: string, extraEnv: Record<string, string> = {}) =>
  spawnSync(process.execPath, ['--import', 'tsx', seedScript], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: nodeEnv, DB_DATABASE: database, ...extraEnv },
  });

describe('Arabic development seed CLI guard', () => {
  it('refuses test and production environments before connecting', () => {
    const test = runScript('test', 'mouna_test');
    expect(test.status).toBe(1);
    expect(test.stderr).toContain('requires NODE_ENV=development and DB_DATABASE=mouna_dev');
    const production = runScript('production', 'mouna_prod', { DB_SSL: 'true' });
    expect(production.status).toBe(1);
    expect(production.stderr).toContain('requires NODE_ENV=development and DB_DATABASE=mouna_dev');
  }, 20_000);

  it('refuses development mode unless the database is mouna_dev', () => {
    const result = runScript('development', 'mouna_test');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('requires NODE_ENV=development and DB_DATABASE=mouna_dev');
  }, 20_000);
});

describeDatabase('Arabic development data seed (PostgreSQL)', () => {
  let db: DataSource;
  beforeAll(async () => {
    db = new DataSource({ ...createDataSourceOptions(), entities: [] });
    await db.initialize();
    const [{ current_database: currentDatabase }] = await db.query('SELECT current_database() AS current_database');
    expect(currentDatabase).toBe(process.env.DB_DATABASE);
    expect(currentDatabase).toMatch(/_test$/);
  });
  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  it('is idempotent, keeps existing rows unchanged, and creates valid catalog references', async () => {
    await db.transaction(async (manager) => {
      await seedCategories(manager);
      const before = await manager.query(`SELECT id, name, status, allows_shipping FROM categories ORDER BY id`);
      await seedArabicDevelopmentData(manager);
      const afterFirst = await manager.query(`SELECT id, name, status, allows_shipping FROM categories ORDER BY id`);
      await seedArabicDevelopmentData(manager);
      const afterSecond = await manager.query(`SELECT id, name, status, allows_shipping FROM categories ORDER BY id`);
      expect(afterFirst).toEqual(before);
      expect(afterSecond).toEqual(afterFirst);

      const products = await manager.query(`SELECT p.name, c.system_key, c.name AS category_name,
        p.channel_shipping, c.allows_shipping, p.season_id, p.grandma_id
        FROM products p JOIN categories c ON c.id = p.category_id
        WHERE p.name LIKE 'تجريبي - %'`);
      expect(products.length).toBeGreaterThanOrEqual(4);
      for (const product of products) {
        expect(product.season_id).toBeTruthy();
        expect(product.grandma_id).toBeTruthy();
        if (product.category_name === 'مونة') expect(product.channel_shipping).toBe(product.allows_shipping);
        if (product.system_key === 'cooked_food') expect(product.channel_shipping).toBe(false);
      }
      const invalid = await manager.query(`SELECT count(*)::int AS count FROM products p
        LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN grandmas g ON g.id=p.grandma_id
        LEFT JOIN seasons s ON s.id=p.season_id WHERE p.name LIKE 'تجريبي - %'
        AND (c.id IS NULL OR g.id IS NULL OR s.id IS NULL)`);
      expect(invalid[0].count).toBe(0);
    });
  });

  it('rolls back earlier inserts when a later product insert fails', async () => {
    const triggerSuffix = randomUUID().replaceAll('-', '');
    const before = await db.query(`SELECT count(*)::int AS count FROM grandmas WHERE name = $1`, ['تجريبي - الجدة أمينة']);
    await expect(db.transaction(async (manager) => {
      await seedCategories(manager);
      await manager.query(`DELETE FROM subscription_plans WHERE name = $1`, ['تجريبي - اشتراك المونة الأسبوعي']);
      await manager.query(`DELETE FROM box_items WHERE box_id IN (SELECT product_id FROM boxes WHERE product_id IN
        (SELECT id FROM products WHERE name = $1))`, ['تجريبي - صندوق المونة']);
      await manager.query(`DELETE FROM boxes WHERE product_id IN (SELECT id FROM products WHERE name = $1)`, ['تجريبي - صندوق المونة']);
      await manager.query(`DELETE FROM products WHERE name LIKE 'تجريبي - %'`);
      await manager.query(`DELETE FROM recipes WHERE grandma_id IN (SELECT id FROM grandmas WHERE name = $1)`, ['تجريبي - الجدة أمينة']);
      await manager.query(`DELETE FROM grandmas WHERE name = $1`, ['تجريبي - الجدة أمينة']);
      await manager.query(`CREATE FUNCTION reject_dev_seed_product_${triggerSuffix}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'intentional seed test failure'; END $$`);
      await manager.query(`CREATE TRIGGER reject_dev_seed_product_${triggerSuffix} BEFORE INSERT ON products
        FOR EACH ROW EXECUTE FUNCTION reject_dev_seed_product_${triggerSuffix}()`);
      await seedArabicDevelopmentData(manager);
    })).rejects.toThrow('intentional seed test failure');
    const after = await db.query(`SELECT count(*)::int AS count FROM grandmas WHERE name = $1`, ['تجريبي - الجدة أمينة']);
    expect(after[0].count).toBe(before[0].count);
  });
});
