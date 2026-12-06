import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryFailedError } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { CreateSubscriptionPlansTable1796002000003 } from '../project/src/database/migrations/1796002000003-CreateSubscriptionPlansTable.js';
import { CreateSubscriptionsTables1796002000005 } from '../project/src/database/migrations/1796002000005-CreateSubscriptionsTables.js';
import { CreatePaymentTransactionsAndRefunds1796002000006 } from '../project/src/database/migrations/1796002000006-CreatePaymentTransactionsAndRefunds.js';
import { LinkNotificationsToSubscriptionDeliveries1796002000009 } from '../project/src/database/migrations/1796002000009-LinkNotificationsToSubscriptionDeliveries.js';
import {
  describeIsolatedReversibility,
  withIsolatedMigrationDatabase,
} from './helpers/isolated-migration-database.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';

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

function migrationFileExists(fragment: string): boolean {
  const directory = path.resolve(process.cwd(), 'src/database/migrations');
  return readdirSync(directory).some((name) => name.includes(fragment));
}

describeDatabase('Subscription plans database layer (P1)', () => {
  let db: DataSource;
  let grandma: Grandma;
  let boxProduct: Product;
  let season: Season;
  let category: Category;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        Category,
        Season,
        Grandma,
        VoiceMessage,
        Product,
        Box,
        SubscriptionPlan,
      ],
    });
    await db.initialize();

    category = await db.getRepository(Category).save({
      name: `plan-db-cat-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: true,
    });
    grandma = await db.getRepository(Grandma).save({
      name: 'خطة اختبار',
      status: 'active',
    });
    boxProduct = await db.getRepository(Product).save({
      name: 'صندوق الخطة',
      grandma_id: grandma.id,
      category_id: category.id,
      price: '12.50',
      sale_unit: 'صندوق',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '5',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });
    await db.getRepository(Box).save({ product_id: boxProduct.id });
    season = await db.getRepository(Season).save({
      name: 'موسم اختبار',
      start_date: '2026-01-01',
      end_date: '2026-03-31',
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    const planTablePresent =
      (
        await db.query<{ exists: boolean }[]>(
          `SELECT to_regclass('public.subscription_plans') IS NOT NULL AS exists`,
        )
      )[0]?.exists === true;
    if (planTablePresent) {
      await db.getRepository(SubscriptionPlan).delete({ grandma_id: grandma.id });
    }
    await db.getRepository(Box).delete({ product_id: boxProduct.id });
    await db.getRepository(Product).delete(boxProduct.id);
    await db.getRepository(Season).delete(season.id);
    await db.getRepository(Grandma).delete(grandma.id);
    await db.getRepository(Category).delete(category.id);
    await db.destroy();
  });

  it('discovers the subscription plans migration in the migrations directory', () => {
    expect(
      migrationFileExists('1796002000003-CreateSubscriptionPlansTable'),
    ).toBe(true);
    const migrations = dataSource.options.migrations as string[];
    expect(migrations.join('/')).toMatch(/migrations[/\\]\*\.ts$/);
  });

  it('exposes subscription_plans columns and enum types after migration', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'subscription_plans'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'grandma_id',
      'season_id',
      'box_id',
      'plan_type',
      'name',
      'image_url',
      'price',
      'duration_days',
      'deliveries_count',
      'availability_status',
      'created_at',
      'updated_at',
    ]);

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace
         AND typname IN ('plan_type', 'plan_availability_status')
       ORDER BY typname`,
    );
    expect(enums.map((row) => row.typname)).toEqual([
      'plan_availability_status',
      'plan_type',
    ]);
  });

  it('accepts valid grandma, box, and optional season references', async () => {
    const repo = db.getRepository(SubscriptionPlan);
    const withSeason = await repo.save({
      grandma_id: grandma.id,
      season_id: season.id,
      box_id: boxProduct.id,
      plan_type: 'seasonal',
      name: 'خطة موسمية',
      price: '99.00',
      duration_days: 90,
      deliveries_count: 3,
      availability_status: 'active',
    });
    const withoutSeason = await repo.save({
      grandma_id: grandma.id,
      season_id: null,
      box_id: boxProduct.id,
      plan_type: 'weekly',
      name: 'خطة أسبوعية',
      price: '25.00',
      duration_days: 7,
      deliveries_count: 1,
      availability_status: 'active',
    });
    expect(withSeason.season_id).toBe(season.id);
    expect(withoutSeason.season_id).toBeNull();
    await repo.delete([withSeason.id, withoutSeason.id]);
  });

  it('rejects invalid grandma_id and box_id references', async () => {
    const repo = db.getRepository(SubscriptionPlan);
    const base = {
      plan_type: 'weekly' as const,
      name: 'خطة رفض',
      price: '10.00',
      duration_days: 7,
      deliveries_count: 1,
      availability_status: 'active' as const,
    };
    await expect(
      repo.save({ ...base, grandma_id: grandma.id + 9_000_000, box_id: boxProduct.id }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, grandma_id: grandma.id, box_id: boxProduct.id + 9_000_000 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('rejects NULL box_id at the database layer', async () => {
    await expect(
      db.query(
        `INSERT INTO subscription_plans (
          grandma_id, season_id, box_id, plan_type, name, price,
          duration_days, deliveries_count, availability_status
        ) VALUES ($1, NULL, NULL, 'weekly', 'بدون صندوق', 10.00, 7, 1, 'active')`,
        [grandma.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('persists a plan price independent of the linked box catalog price', async () => {
    const repo = db.getRepository(SubscriptionPlan);
    const plan = await repo.save({
      grandma_id: grandma.id,
      box_id: boxProduct.id,
      plan_type: 'weekly',
      name: 'سعر مستقل',
      price: '50.00',
      duration_days: 7,
      deliveries_count: 1,
      availability_status: 'active',
    });
    const product = await db.getRepository(Product).findOneByOrFail({ id: boxProduct.id });
    expect(product.price).toBe('12.50');
    expect(plan.price).toBe('50.00');
    await repo.delete(plan.id);
  });

  it('rejects zero or negative duration_days and deliveries_count', async () => {
    const repo = db.getRepository(SubscriptionPlan);
    const base = {
      grandma_id: grandma.id,
      box_id: boxProduct.id,
      plan_type: 'weekly' as const,
      name: 'قيود',
      price: '10.00',
      availability_status: 'active' as const,
    };
    await expect(
      repo.save({ ...base, duration_days: 0, deliveries_count: 1 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, duration_days: -1, deliveries_count: 1 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, duration_days: 7, deliveries_count: 0 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, duration_days: 7, deliveries_count: -2 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('rejects invalid enum values', async () => {
    await expect(
      db.query(
        `INSERT INTO subscription_plans (
          grandma_id, box_id, plan_type, name, price,
          duration_days, deliveries_count, availability_status
        ) VALUES ($1, $2, 'monthly', 'نوع خاطئ', 10.00, 7, 1, 'active')`,
        [grandma.id, boxProduct.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      db.query(
        `INSERT INTO subscription_plans (
          grandma_id, box_id, plan_type, name, price,
          duration_days, deliveries_count, availability_status
        ) VALUES ($1, $2, 'weekly', 'حالة خاطئة', 10.00, 7, 1, 'hidden')`,
        [grandma.id, boxProduct.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('blocks deleting a referenced grandma or box product', async () => {
    const repo = db.getRepository(SubscriptionPlan);
    const plan = await repo.save({
      grandma_id: grandma.id,
      box_id: boxProduct.id,
      plan_type: 'weekly',
      name: 'حماية FK',
      price: '10.00',
      duration_days: 7,
      deliveries_count: 1,
      availability_status: 'active',
    });

    await expect(db.getRepository(Grandma).delete(grandma.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(Product).delete(boxProduct.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(
      db.getRepository(Box).delete({ product_id: boxProduct.id }),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await repo.delete(plan.id);
  });
});

describeIsolatedReversibility(
  'Subscription plans migration reversibility (isolated database)',
  () => {
    it('rolls back the migration down and up without dropping parent tables', async () => {
      await withIsolatedMigrationDatabase(
        'subscription-plans',
        [
          Category,
          Season,
          Grandma,
          VoiceMessage,
          Product,
          Box,
          SubscriptionPlan,
        ],
        async (isolatedDb) => {
          const category = await isolatedDb.getRepository(Category).save({
            name: `plans-rev-cat-${Date.now()}-${process.pid}`,
            status: 'active',
            allows_shipping: true,
          });
          const grandma = await isolatedDb.getRepository(Grandma).save({
            name: 'خطة عزل',
            status: 'active',
          });
          const boxProduct = await isolatedDb.getRepository(Product).save({
            name: 'صندوق عزل',
            grandma_id: grandma.id,
            category_id: category.id,
            price: '12.50',
            sale_unit: 'صندوق',
            status: 'active',
            fulfillment_type: 'ready',
            stock: '5',
            allow_scheduling: false,
            channel_regular: true,
            channel_shipping: false,
            channel_event: false,
          });
          await isolatedDb.getRepository(Box).save({ product_id: boxProduct.id });
          await isolatedDb.getRepository(Season).save({
            name: 'موسم عزل',
            start_date: '2026-01-01',
            end_date: '2026-03-31',
          });

          const runner = isolatedDb.createQueryRunner();
          await runner.connect();
          const paymentsMigration = new CreatePaymentTransactionsAndRefunds1796002000006();
          const subscriptionsMigration = new CreateSubscriptionsTables1796002000005();
          const reminderLinkMigration = new LinkNotificationsToSubscriptionDeliveries1796002000009();
          const migration = new CreateSubscriptionPlansTable1796002000003();
          let tableRestored = true;
          let dependentsRolledBack = false;
          let reminderLinkRolledBack = false;
          try {
            await reminderLinkMigration.down(runner);
            reminderLinkRolledBack = true;
            await paymentsMigration.down(runner);
            await subscriptionsMigration.down(runner);
            dependentsRolledBack = true;
            await migration.down(runner);
            tableRestored = false;
            expect(
              (
                await isolatedDb.query<{ exists: boolean }[]>(
                  `SELECT to_regclass('public.subscription_plans') IS NOT NULL AS exists`,
                )
              )[0]?.exists,
            ).toBe(false);

            expect(
              await isolatedDb.getRepository(Grandma).countBy({ id: grandma.id }),
            ).toBe(1);
            expect(
              await isolatedDb.getRepository(Box).countBy({ product_id: boxProduct.id }),
            ).toBe(1);

            await migration.up(runner);
            tableRestored = true;
            expect(
              (
                await isolatedDb.query<{ exists: boolean }[]>(
                  `SELECT to_regclass('public.subscription_plans') IS NOT NULL AS exists`,
                )
              )[0]?.exists,
            ).toBe(true);
          } finally {
            if (!tableRestored) {
              await migration.up(runner);
            }
            if (dependentsRolledBack) {
              await subscriptionsMigration.up(runner);
              await paymentsMigration.up(runner);
              await reminderLinkMigration.up(runner);
            } else if (reminderLinkRolledBack) {
              await reminderLinkMigration.up(runner);
            }
            await runner.release();
          }
        },
      );
    }, 120_000);
  },
);
