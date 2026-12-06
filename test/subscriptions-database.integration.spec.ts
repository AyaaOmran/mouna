import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryFailedError } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { CreateSubscriptionsTables1796002000005 } from '../project/src/database/migrations/1796002000005-CreateSubscriptionsTables.js';
import { CreatePaymentTransactionsAndRefunds1796002000006 } from '../project/src/database/migrations/1796002000006-CreatePaymentTransactionsAndRefunds.js';
import { LinkNotificationsToSubscriptionDeliveries1796002000009 } from '../project/src/database/migrations/1796002000009-LinkNotificationsToSubscriptionDeliveries.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { SubscriptionCancellationRequest } from '../project/src/modules/subscriptions/entities/subscription-cancellation-request.entity.js';
import { SubscriptionDelivery } from '../project/src/modules/subscriptions/entities/subscription-delivery.entity.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { Subscription } from '../project/src/modules/subscriptions/entities/subscription.entity.js';
import {
  describeIsolatedReversibility,
  withIsolatedMigrationDatabase,
} from './helpers/isolated-migration-database.js';
import { uniqueTestPhone } from './helpers/unique-phone.js';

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

function baseSubscription(overrides: Partial<Subscription> = {}): Partial<Subscription> {
  return {
    status: 'pending_payment',
    start_date: '2026-02-01',
    subtotal: '50.00',
    fee_amount: '15.00',
    total_price: '65.00',
    ...overrides,
  };
}

describeDatabase('Subscriptions database layer', () => {
  let db: DataSource;
  let category: Category;
  let grandma: Grandma;
  let boxProduct: Product;
  let season: Season;
  let plan: SubscriptionPlan;
  let customer: User;
  let admin: User;
  let zone: DeliveryZone;
  let address: Address;
  let paymentMethod: PaymentMethod;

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
        Subscription,
        SubscriptionDelivery,
        SubscriptionCancellationRequest,
        User,
        Address,
        City,
        DeliveryZone,
        PaymentMethod,
      ],
    });
    await db.initialize();

    category = await db.getRepository(Category).save({
      name: `subs-db-cat-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: true,
    });
    grandma = await db.getRepository(Grandma).save({
      name: 'جدّة الاشتراكات',
      status: 'active',
    });
    boxProduct = await db.getRepository(Product).save({
      name: 'صندوق الاشتراك',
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
      name: 'موسم اشتراك',
      start_date: '2026-01-01',
      end_date: '2026-03-31',
    });
    plan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id,
      season_id: season.id,
      box_id: boxProduct.id,
      plan_type: 'weekly',
      name: 'خطة أسبوعية',
      price: '50.00',
      duration_days: 7,
      deliveries_count: 4,
      availability_status: 'active',
    });
    customer = await db.getRepository(User).save({
      role: UserRole.CUSTOMER,
      first_name: 'مشترك',
      last_name: 'اختبار',
      phone: uniqueTestPhone(),
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
    admin = await db.getRepository(User).save({
      role: UserRole.ADMIN,
      first_name: 'مشرف',
      last_name: 'اختبار',
      phone: `+9638${String(Date.now()).slice(-8)}`,
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
    zone = await createTestDeliveryZone(db, {
      name: `subs-zone-${Date.now()}-${process.pid}`,
      fee: '5.00',
      isActive: true,
    });
    address = await createTestAddress(db, {
      user_id: customer.id,
      zone,
      street: 'شارع الاشتراك',
      phone: customer.phone,
      is_default: true,
    });
    paymentMethod = await db.getRepository(PaymentMethod).save({
      name: `subs-pay-${Date.now()}`,
      type: 'electronic',
      isActive: true,
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    await db.query(
      `DELETE FROM subscription_cancellation_requests WHERE subscription_id IN (
        SELECT id FROM subscriptions WHERE customer_id = $1
      )`,
      [customer.id],
    );
    await db.query(
      `DELETE FROM subscription_deliveries WHERE subscription_id IN (
        SELECT id FROM subscriptions WHERE customer_id = $1
      )`,
      [customer.id],
    );
    await db.query(`DELETE FROM subscriptions WHERE customer_id = $1`, [customer.id]);
    await db.getRepository(SubscriptionPlan).delete(plan.id);
    await db.getRepository(Address).delete({ user_id: customer.id });
    await db.getRepository(User).delete([customer.id, admin.id]);
    await db.getRepository(Box).delete({ product_id: boxProduct.id });
    await db.getRepository(Product).delete(boxProduct.id);
    await db.getRepository(Season).delete(season.id);
    await db.getRepository(Grandma).delete(grandma.id);
    await db.getRepository(Category).delete(category.id);
    await db.getRepository(PaymentMethod).delete(paymentMethod.id);
    await db.getRepository(DeliveryZone).delete(zone.id);
    await db.destroy();
  });

  it('discovers the subscriptions migration in the migrations directory', () => {
    expect(
      migrationFileExists('1796002000005-CreateSubscriptionsTables'),
    ).toBe(true);
    const migrations = dataSource.options.migrations as string[];
    expect(migrations.join('/')).toMatch(/migrations[/\\]\*\.ts$/);
  });

  it('exposes subscriptions cluster tables, enums, indexes, checks, and foreign keys', async () => {
    const subscriptionColumns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'subscriptions'
       ORDER BY ordinal_position`,
    );
    expect(subscriptionColumns.map((row) => row.column_name)).toEqual([
      'id',
      'plan_id',
      'customer_id',
      'address_id',
      'status',
      'start_date',
      'end_date',
      'payment_method_id',
      'payment_deadline',
      'subtotal',
      'fee_amount',
      'total_price',
      'created_at',
      'updated_at',
    ]);
    expect(
      subscriptionColumns.find((row) => row.column_name === 'payment_status'),
    ).toBeUndefined();
    expect(
      subscriptionColumns.find((row) => row.column_name === 'grandma_id'),
    ).toBeUndefined();

    const deliveryColumns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'subscription_deliveries'
       ORDER BY ordinal_position`,
    );
    expect(deliveryColumns.map((row) => row.column_name)).toEqual([
      'id',
      'subscription_id',
      'delivery_date',
      'status',
      'updated_at',
    ]);
    expect(deliveryColumns.find((row) => row.column_name === 'created_at')).toBeUndefined();
    expect(deliveryColumns.find((row) => row.column_name === 'order_id')).toBeUndefined();
    expect(
      deliveryColumns.find((row) => row.column_name === 'delivery_period_id'),
    ).toBeUndefined();

    const cancelColumns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'subscription_cancellation_requests'
       ORDER BY ordinal_position`,
    );
    expect(cancelColumns.map((row) => row.column_name)).toEqual([
      'id',
      'subscription_id',
      'requested_at',
      'reason',
      'status',
      'reviewed_by',
      'reviewed_at',
    ]);

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace
         AND typname IN (
           'subscription_status',
           'subscription_delivery_status',
           'cancellation_request_status'
         )
       ORDER BY typname`,
    );
    expect(enums.map((row) => row.typname)).toEqual([
      'cancellation_request_status',
      'subscription_delivery_status',
      'subscription_status',
    ]);

    const subscriptionIndexes = await db.query<{ indexname: string }[]>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'subscriptions'`,
    );
    expect(subscriptionIndexes.map((row) => row.indexname)).toContain(
      'idx_subscriptions_status_payment_deadline',
    );

    const deliveryIndexes = await db.query<{ indexname: string }[]>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'subscription_deliveries'`,
    );
    expect(deliveryIndexes.map((row) => row.indexname)).toContain(
      'idx_subscription_deliveries_subscription_status_delivery_date',
    );

    const cancelIndexes = await db.query<{ indexname: string; indexdef: string }[]>(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'subscription_cancellation_requests'`,
    );
    expect(
      cancelIndexes.some(
        (row) => row.indexdef.includes('pending') && row.indexdef.toLowerCase().includes('unique'),
      ),
    ).toBe(false);

    const checks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.subscriptions'::regclass AND contype = 'c'`,
    );
    expect(checks.map((row) => row.conname)).toContain('chk_subscription_total_price');
  });

  it('inserts a valid subscription with nullable fields', async () => {
    const repo = db.getRepository(Subscription);
    const subscription = await repo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
        payment_method_id: paymentMethod.id,
        payment_deadline: new Date('2026-02-02T12:00:00.000Z'),
        end_date: '2026-03-01',
      }),
    );
    expect(subscription.status).toBe('pending_payment');
    expect(subscription.total_price).toBe('65.00');
    await repo.delete(subscription.id);
  });

  it('accepts null end_date, payment_method_id, and payment_deadline', async () => {
    const repo = db.getRepository(Subscription);
    const subscription = await repo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
        end_date: null,
        payment_method_id: null,
        payment_deadline: null,
      }),
    );
    expect(subscription.end_date).toBeNull();
    expect(subscription.payment_method_id).toBeNull();
    expect(subscription.payment_deadline).toBeNull();
    await repo.delete(subscription.id);
  });

  it('rejects inconsistent totals and invalid foreign keys on subscriptions', async () => {
    await expect(
      db.query(
        `INSERT INTO subscriptions (
          plan_id, customer_id, address_id, start_date, subtotal, fee_amount, total_price
        ) VALUES ($1, $2, $3, '2026-02-01', 50.00, 15.00, 60.00)`,
        [plan.id, customer.id, address.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO subscriptions (
          plan_id, customer_id, address_id, start_date, subtotal, fee_amount, total_price
        ) VALUES ($1, $2, $3, '2026-02-01', 50.00, 15.00, 65.00)`,
        [plan.id + 9_000_000, customer.id, address.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO subscriptions (
          plan_id, customer_id, address_id, start_date, subtotal, fee_amount, total_price
        ) VALUES ($1, $2, $3, '2026-02-01', 50.00, 15.00, 65.00)`,
        [plan.id, customer.id + 9_000_000, address.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO subscriptions (
          plan_id, customer_id, address_id, start_date, subtotal, fee_amount, total_price
        ) VALUES ($1, $2, $3, '2026-02-01', 50.00, 15.00, 65.00)`,
        [plan.id, customer.id, address.id + 9_000_000],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    const sub = await db.getRepository(Subscription).save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    await expect(
      db.query(
        `INSERT INTO subscriptions (
          plan_id, customer_id, address_id, start_date, payment_method_id,
          subtotal, fee_amount, total_price
        ) VALUES ($1, $2, $3, '2026-02-01', $4, 50.00, 15.00, 65.00)`,
        [plan.id, customer.id, address.id, paymentMethod.id + 9_000_000],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await db.getRepository(Subscription).delete(sub.id);
  });

  it('rejects invalid subscription enum values', async () => {
    await expect(
      db.query(
        `INSERT INTO subscriptions (
          plan_id, customer_id, address_id, start_date, status,
          subtotal, fee_amount, total_price
        ) VALUES ($1, $2, $3, '2026-02-01', 'awaiting_payment', 50.00, 15.00, 65.00)`,
        [plan.id, customer.id, address.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('blocks deleting parents referenced by a subscription', async () => {
    const repo = db.getRepository(Subscription);
    const subscription = await repo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
        payment_method_id: paymentMethod.id,
      }),
    );

    await expect(db.getRepository(SubscriptionPlan).delete(plan.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(User).delete(customer.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(Address).delete(address.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(PaymentMethod).delete(paymentMethod.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );

    await repo.delete(subscription.id);
  });

  it('inserts a subscription delivery with default status scheduled', async () => {
    const subRepo = db.getRepository(Subscription);
    const deliveryRepo = db.getRepository(SubscriptionDelivery);
    const subscription = await subRepo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    const delivery = await deliveryRepo.save({
      subscription_id: subscription.id,
      delivery_date: '2026-02-08',
    });
    expect(delivery.status).toBe('scheduled');
    await deliveryRepo.delete(delivery.id);
    await subRepo.delete(subscription.id);
  });

  it('rejects invalid delivery references and enum values', async () => {
    await expect(
      db.query(
        `INSERT INTO subscription_deliveries (subscription_id, delivery_date)
         VALUES ($1, '2026-02-08')`,
        [9_000_001],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    const sub = await db.getRepository(Subscription).save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    await expect(
      db.query(
        `INSERT INTO subscription_deliveries (subscription_id, delivery_date, status)
         VALUES ($1, '2026-02-08', 'shipped')`,
        [sub.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await db.getRepository(Subscription).delete(sub.id);
  });

  it('blocks deleting a subscription that has deliveries', async () => {
    const subRepo = db.getRepository(Subscription);
    const deliveryRepo = db.getRepository(SubscriptionDelivery);
    const subscription = await subRepo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    const delivery = await deliveryRepo.save({
      subscription_id: subscription.id,
      delivery_date: '2026-02-15',
    });
    await expect(subRepo.delete(subscription.id)).rejects.toBeInstanceOf(QueryFailedError);
    await deliveryRepo.delete(delivery.id);
    await subRepo.delete(subscription.id);
  });

  it('inserts a valid cancellation request with nullable review fields', async () => {
    const subRepo = db.getRepository(Subscription);
    const requestRepo = db.getRepository(SubscriptionCancellationRequest);
    const subscription = await subRepo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    const request = await requestRepo.save({
      subscription_id: subscription.id,
      requested_at: new Date('2026-02-10T10:00:00.000Z'),
      reason: null,
      reviewed_by: null,
      reviewed_at: null,
    });
    expect(request.status).toBe('pending');
    expect(request.reason).toBeNull();
    await requestRepo.delete(request.id);
    await subRepo.delete(subscription.id);
  });

  it('rejects invalid cancellation subscription and reviewer references', async () => {
    await expect(
      db.query(
        `INSERT INTO subscription_cancellation_requests (subscription_id, requested_at)
         VALUES ($1, now())`,
        [9_000_001],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    const sub = await db.getRepository(Subscription).save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    await expect(
      db.query(
        `INSERT INTO subscription_cancellation_requests (
          subscription_id, requested_at, reviewed_by
        ) VALUES ($1, now(), $2)`,
        [sub.id, admin.id + 9_000_000],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await db.getRepository(Subscription).delete(sub.id);
  });

  it('sets reviewed_by to null when the reviewer user is deleted', async () => {
    const reviewer = await db.getRepository(User).save({
      role: UserRole.ADMIN,
      first_name: 'مراجع',
      last_name: 'مؤقت',
      phone: `+9637${String(Date.now()).slice(-8)}`,
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
    const subRepo = db.getRepository(Subscription);
    const requestRepo = db.getRepository(SubscriptionCancellationRequest);
    const subscription = await subRepo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    const request = await requestRepo.save({
      subscription_id: subscription.id,
      requested_at: new Date('2026-02-11T10:00:00.000Z'),
      reviewed_by: reviewer.id,
      reviewed_at: new Date('2026-02-12T10:00:00.000Z'),
      status: 'approved',
    });
    await db.getRepository(User).delete(reviewer.id);
    const reloaded = await requestRepo.findOneByOrFail({ id: request.id });
    expect(reloaded.reviewed_by).toBeNull();
    await requestRepo.delete(request.id);
    await subRepo.delete(subscription.id);
  });

  it('blocks deleting a subscription that has cancellation requests', async () => {
    const subRepo = db.getRepository(Subscription);
    const requestRepo = db.getRepository(SubscriptionCancellationRequest);
    const subscription = await subRepo.save(
      baseSubscription({
        plan_id: plan.id,
        customer_id: customer.id,
        address_id: address.id,
      }),
    );
    const request = await requestRepo.save({
      subscription_id: subscription.id,
      requested_at: new Date('2026-02-13T10:00:00.000Z'),
    });
    await expect(subRepo.delete(subscription.id)).rejects.toBeInstanceOf(QueryFailedError);
    await requestRepo.delete(request.id);
    await subRepo.delete(subscription.id);
  });

});

describeIsolatedReversibility('Subscriptions migration reversibility (isolated database)', () => {
  it('rolls back the migration down and up without dropping parent tables', async () => {
    await withIsolatedMigrationDatabase(
      'subscriptions',
      [
        Category,
        Season,
        Grandma,
        VoiceMessage,
        Product,
        Box,
        SubscriptionPlan,
        User,
      ],
      async (isolatedDb) => {
      const category = await isolatedDb.getRepository(Category).save({
        name: `subs-rev-cat-${Date.now()}-${process.pid}`,
        status: 'active',
        allows_shipping: true,
      });
      const grandma = await isolatedDb.getRepository(Grandma).save({
        name: 'جدّة عزل الاشتراكات',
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
      const season = await isolatedDb.getRepository(Season).save({
        name: 'موسم عزل',
        start_date: '2026-01-01',
        end_date: '2026-03-31',
      });
      const plan = await isolatedDb.getRepository(SubscriptionPlan).save({
        grandma_id: grandma.id,
        season_id: season.id,
        box_id: boxProduct.id,
        plan_type: 'weekly',
        name: 'خطة عزل',
        price: '50.00',
        duration_days: 7,
        deliveries_count: 4,
        availability_status: 'active',
      });
      const customer = await isolatedDb.getRepository(User).save({
        role: UserRole.CUSTOMER,
        first_name: 'مشترك',
        last_name: 'عزل',
        phone: uniqueTestPhone(),
        password_hash: 'hashed',
        status: UserStatus.ACTIVE,
      });

      const runner = isolatedDb.createQueryRunner();
      await runner.connect();
      const paymentsMigration = new CreatePaymentTransactionsAndRefunds1796002000006();
      const reminderLinkMigration = new LinkNotificationsToSubscriptionDeliveries1796002000009();
      const migration = new CreateSubscriptionsTables1796002000005();
      let tablesRestored = true;
      let paymentsRolledBack = false;
      let reminderLinkRolledBack = false;
      try {
        await reminderLinkMigration.down(runner);
        reminderLinkRolledBack = true;
        await paymentsMigration.down(runner);
        paymentsRolledBack = true;
        await migration.down(runner);
        tablesRestored = false;
        for (const table of [
          'subscription_cancellation_requests',
          'subscription_deliveries',
          'subscriptions',
        ]) {
          expect(
            (
              await isolatedDb.query<{ exists: boolean }[]>(
                `SELECT to_regclass('public.${table}') IS NOT NULL AS exists`,
              )
            )[0]?.exists,
          ).toBe(false);
        }

        expect(await isolatedDb.getRepository(SubscriptionPlan).countBy({ id: plan.id })).toBe(1);
        expect(await isolatedDb.getRepository(User).countBy({ id: customer.id })).toBe(1);

        await migration.up(runner);
        tablesRestored = true;

        expect(
          (
            await isolatedDb.query<{ exists: boolean }[]>(
              `SELECT to_regclass('public.subscriptions') IS NOT NULL AS exists`,
            )
          )[0]?.exists,
        ).toBe(true);
      } finally {
        if (!tablesRestored) {
          await migration.up(runner);
        }
        if (paymentsRolledBack) {
          await paymentsMigration.up(runner);
        }
        if (reminderLinkRolledBack) {
          await reminderLinkMigration.up(runner);
        }
        await runner.release();
      }
    },
    );
  }, 120_000);
});

describeIsolatedReversibility('Subscription delivery reminder link migration reversibility (isolated database)', () => {
  it('rolls migration 1796002000009 down and up without changing subscription delivery tables', async () => {
    await withIsolatedMigrationDatabase('subscription-reminder-link', [], async (isolatedDb) => {
      const runner = isolatedDb.createQueryRunner();
      await runner.connect();
      const migration = new LinkNotificationsToSubscriptionDeliveries1796002000009();
      let restored = true;
      const columnExists = async () => {
        const result = await isolatedDb.query<Array<{ exists: boolean }>>(`
          SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'subscription_delivery_id'
          ) AS exists
        `);
        return result[0]!.exists;
      };
      const indexExists = async () => {
        const result = await isolatedDb.query<Array<{ exists: boolean }>>(
          `SELECT to_regclass('public.uq_subscription_delivery_reminder') IS NOT NULL AS exists`,
        );
        return result[0]!.exists;
      };
      try {
        expect(await columnExists()).toBe(true);
        expect(await indexExists()).toBe(true);
        expect((await isolatedDb.query<Array<{ exists: boolean }>>(
          `SELECT to_regclass('public.subscription_deliveries') IS NOT NULL AS exists`,
        ))[0]!.exists).toBe(true);

        await migration.down(runner);
        restored = false;
        expect(await columnExists()).toBe(false);
        expect(await indexExists()).toBe(false);
        expect((await isolatedDb.query<Array<{ exists: boolean }>>(
          `SELECT to_regclass('public.subscription_deliveries') IS NOT NULL AS exists`,
        ))[0]!.exists).toBe(true);

        await migration.up(runner);
        restored = true;
        expect(await columnExists()).toBe(true);
        expect(await indexExists()).toBe(true);
      } finally {
        if (!restored) await migration.up(runner);
        await runner.release();
      }
    });
  }, 120_000);
});
