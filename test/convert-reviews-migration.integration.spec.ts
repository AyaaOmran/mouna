import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { ConvertReviewsToOrderItems1796002000010 } from '../project/src/database/migrations/1796002000010-ConvertReviewsToOrderItems.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('A configured test database is required');
(configured ? describe : describe.skip)('ConvertReviewsToOrderItems migration', () => {
  let db: DataSource;

  beforeAll(async () => {
    db = new DataSource({ ...createDataSourceOptions(undefined, false), entities: [] });
    await db.initialize();
  });

  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  it('converts an isolated order-level fixture and can revert it while empty', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    try {
      await runner.query('CREATE TEMP TABLE products (id integer PRIMARY KEY) ON COMMIT PRESERVE ROWS');
      await runner.query('CREATE TEMP TABLE order_items (id integer PRIMARY KEY) ON COMMIT PRESERVE ROWS');
      await runner.query('CREATE TEMP TABLE orders (id integer PRIMARY KEY) ON COMMIT PRESERVE ROWS');
      await runner.query(`CREATE TEMP TABLE reviews (
        id serial PRIMARY KEY,
        order_id integer NOT NULL,
        rating integer NOT NULL,
        comment text NULL,
        published_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_reviews_order_id" UNIQUE (order_id),
        CONSTRAINT "FK_reviews_order" FOREIGN KEY (order_id) REFERENCES orders(id),
        CONSTRAINT "CHK_reviews_rating" CHECK (rating BETWEEN 1 AND 5)
      ) ON COMMIT PRESERVE ROWS`);
      await runner.query('INSERT INTO orders (id) VALUES (10)');
      await runner.query('INSERT INTO products (id) VALUES (20)');
      await runner.query('INSERT INTO order_items (id) VALUES (30)');
      await runner.query('INSERT INTO reviews (order_id, rating, published_at) VALUES (10, 4, now())');

      await runner.startTransaction();
      const migration = new ConvertReviewsToOrderItems1796002000010();
      await migration.up(runner);
      const converted = await runner.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema()) AND table_name = 'reviews' ORDER BY ordinal_position`);
      expect(converted.map((row: { column_name: string }) => row.column_name)).toContain('order_item_id');
      expect(converted.map((row: { column_name: string }) => row.column_name)).toContain('product_id');
      expect(converted.map((row: { column_name: string }) => row.column_name)).not.toContain('order_id');
      expect(await runner.query('SELECT count(*)::integer AS count FROM reviews')).toMatchObject([{ count: 0 }]);

      await migration.down(runner);
      const reverted = await runner.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema()) AND table_name = 'reviews' ORDER BY ordinal_position`);
      expect(reverted.map((row: { column_name: string }) => row.column_name)).toContain('order_id');
      expect(reverted.map((row: { column_name: string }) => row.column_name)).not.toContain('order_item_id');
      await runner.rollbackTransaction();
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.query('DROP TABLE IF EXISTS pg_temp.reviews, pg_temp.order_items, pg_temp.orders, pg_temp.products');
      await runner.release();
    }
  });

  it('refuses to revert while item-level review rows remain', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    try {
      await runner.query(`CREATE TEMP TABLE reviews (
        id serial PRIMARY KEY,
        order_item_id integer NOT NULL,
        product_id integer NOT NULL
      ) ON COMMIT PRESERVE ROWS`);
      await runner.query('INSERT INTO reviews (order_item_id, product_id) VALUES (30, 20)');

      await expect(new ConvertReviewsToOrderItems1796002000010().down(runner))
        .rejects.toThrow('Cannot revert item reviews while review rows exist');
      const columns = await runner.query(`SELECT column_name FROM information_schema.columns
        WHERE table_schema = (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema())
          AND table_name = 'reviews'`);
      expect(columns.map((row: { column_name: string }) => row.column_name)).toEqual(['id', 'order_item_id', 'product_id']);
      expect(await runner.query('SELECT count(*)::integer AS count FROM reviews')).toMatchObject([{ count: 1 }]);
    } finally {
      await runner.query('DROP TABLE IF EXISTS pg_temp.reviews');
      await runner.release();
    }
  });
});
