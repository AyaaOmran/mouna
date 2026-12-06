import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryFailedError } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { CreateOrdersTables1796002000004 } from '../project/src/database/migrations/1796002000004-CreateOrdersTables.js';
import { CreatePaymentTransactionsAndRefunds1796002000006 } from '../project/src/database/migrations/1796002000006-CreatePaymentTransactionsAndRefunds.js';
import { CreateReviewsTable1796002000007 } from '../project/src/database/migrations/1796002000007-CreateReviewsTable.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { DeliveryPeriod } from '../project/src/modules/delivery/entities/delivery-period.entity.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { ShippingCity } from '../project/src/modules/delivery/entities/shipping-city.entity.js';
import { ShippingCountry } from '../project/src/modules/delivery/entities/shipping-country.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { OrderEventDetail } from '../project/src/modules/orders/entities/order-event-detail.entity.js';
import { OrderGiftDetail } from '../project/src/modules/orders/entities/order-gift-detail.entity.js';
import { OrderItem } from '../project/src/modules/orders/entities/order-item.entity.js';
import { OrderShippingDetail } from '../project/src/modules/orders/entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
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

function baseOrder(overrides: Partial<Order> = {}): Partial<Order> {
  return {
    order_type: 'regular',
    subtotal: '100.00',
    fee_amount: '10.00',
    total_amount: '110.00',
    ...overrides,
  };
}

describeDatabase('Orders database layer', () => {
  let db: DataSource;
  let category: Category;
  let grandma: Grandma;
  let product: Product;
  let customer: User;
  let zone: DeliveryZone;
  let address: Address;
  let paymentMethod: PaymentMethod;
  let deliveryPeriod: DeliveryPeriod;
  let shippingCountry: ShippingCountry;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        User,
        Address,
        City,
        DeliveryZone,
        DeliveryPeriod,
        ShippingCountry,
        ShippingCity,
        PaymentMethod,
        Category,
        Season,
        Grandma,
        Product,
        Order,
        OrderItem,
        OrderShippingDetail,
        OrderEventDetail,
        OrderGiftDetail,
        OrderStatusHistory,
      ],
    });
    await db.initialize();

    category = await db.getRepository(Category).save({
      name: `orders-db-cat-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: true,
    });
    grandma = await db.getRepository(Grandma).save({
      name: 'جدّة الطلبات',
      status: 'active',
    });
    product = await db.getRepository(Product).save({
      name: 'منتج الطلب الأصلي',
      grandma_id: grandma.id,
      category_id: category.id,
      price: '25.00',
      sale_unit: 'كيلو',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '10',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });
    customer = await db.getRepository(User).save({
      role: UserRole.CUSTOMER,
      first_name: 'زبون',
      last_name: 'اختبار',
      phone: uniqueTestPhone(),
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
    zone = await createTestDeliveryZone(db, {
      name: `orders-zone-${Date.now()}-${process.pid}`,
      fee: '5.00',
      isActive: true,
    });
    address = await createTestAddress(db, {
      user_id: customer.id,
      zone,
      street: 'شارع الطلب',
      phone: customer.phone,
      is_default: true,
    });
    paymentMethod = await db.getRepository(PaymentMethod).save({
      name: `cash-${Date.now()}`,
      type: 'cash_on_delivery',
      isActive: true,
    });
    deliveryPeriod = await db.getRepository(DeliveryPeriod).save({
      name: `period-${Date.now()}`,
      startTime: '09:00:00',
      endTime: '12:00:00',
    });
    shippingCountry = await db.getRepository(ShippingCountry).save({
      name: `country-${Date.now()}`,
      fee: '15.00',
      isActive: true,
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    if (customer?.id) {
      await db.query(
        `DELETE FROM order_status_histories WHERE order_id IN (SELECT id FROM orders WHERE customer_id = $1)`,
        [customer.id],
      );
      await db.query(
        `DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id = $1)`,
        [customer.id],
      );
      await db.query(`DELETE FROM orders WHERE customer_id = $1`, [customer.id]);
      await db.getRepository(Address).delete({ user_id: customer.id });
      await db.getRepository(User).delete(customer.id);
    }
    if (product?.id) await db.getRepository(Product).delete(product.id);
    if (grandma?.id) await db.getRepository(Grandma).delete(grandma.id);
    if (category?.id) await db.getRepository(Category).delete(category.id);
    if (deliveryPeriod?.id) await db.getRepository(DeliveryPeriod).delete(deliveryPeriod.id);
    if (paymentMethod?.id) await db.getRepository(PaymentMethod).delete(paymentMethod.id);
    if (shippingCountry?.id) await db.getRepository(ShippingCountry).delete(shippingCountry.id);
    if (zone?.id) await db.getRepository(DeliveryZone).delete(zone.id);
    await db.destroy();
  });

  it('discovers the orders migration in the migrations directory', () => {
    expect(migrationFileExists('1796002000004-CreateOrdersTables')).toBe(true);
    const migrations = dataSource.options.migrations as string[];
    expect(migrations.join('/')).toMatch(/migrations[/\\]\*\.ts$/);
  });

  it('exposes orders columns, enums, indexes, checks, and foreign keys', async () => {
    const columns = await db.query<{ column_name: string; column_default: string | null }[]>(
      `SELECT column_name, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'orders'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'customer_id',
      'grandma_id',
      'order_type',
      'is_scheduled',
      'is_gift',
      'status',
      'payment_status',
      'payment_method_id',
      'address_id',
      'delivery_date',
      'delivery_period_id',
      'prepare_start_date',
      'subtotal',
      'fee_amount',
      'total_amount',
      'customer_notes',
      'delivery_responsible_note',
      'cancel_reason',
      'inventory_held',
      'created_at',
      'updated_at',
    ]);
    expect(columns.find((row) => row.column_name === 'cancel_reason')).toBeDefined();
    expect(columns.find((row) => row.column_name === 'reject_reason')).toBeUndefined();
    expect(columns.find((row) => row.column_name === 'payment_deadline')).toBeUndefined();
    expect(columns.find((row) => row.column_name === 'subscription_id')).toBeUndefined();

    const inventoryDefault = columns.find((row) => row.column_name === 'inventory_held');
    expect(inventoryDefault?.column_default).toMatch(/false/);

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace
         AND typname IN ('order_type', 'order_status', 'order_payment_status', 'event_type')
       ORDER BY typname`,
    );
    expect(enums.map((row) => row.typname)).toEqual([
      'event_type',
      'order_payment_status',
      'order_status',
      'order_type',
    ]);

    const indexes = await db.query<{ indexname: string }[]>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'orders'`,
    );
    const indexNames = indexes.map((row) => row.indexname);
    expect(indexNames).toContain('idx_orders_inventory_held_status');
    expect(indexNames).toContain('idx_orders_customer_status_created');
    expect(indexNames).toContain('idx_orders_grandma_status_delivery');
    expect(indexNames.some((name) => name.includes('payment_deadline'))).toBe(false);

    const checks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.orders'::regclass AND contype = 'c'`,
    );
    expect(checks.map((row) => row.conname)).toContain('chk_order_total_amount');

    const itemColumns = await db.query<
      { column_name: string; data_type: string; is_nullable: string; character_maximum_length: number | null }[]
    >(
      `SELECT column_name, data_type, is_nullable, character_maximum_length
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'order_items'
         AND column_name IN ('product_name', 'quantity', 'unit_price')`,
    );
    const productName = itemColumns.find((row) => row.column_name === 'product_name');
    expect(productName?.data_type).toBe('character varying');
    expect(productName?.character_maximum_length).toBe(200);
    expect(productName?.is_nullable).toBe('NO');
  });

  it('inserts a valid order with inventory_held defaulting to false', async () => {
    const orderRepo = db.getRepository(Order);
    const order = await orderRepo.save(
      baseOrder({
        customer_id: customer.id,
        grandma_id: grandma.id,
        payment_method_id: paymentMethod.id,
        address_id: address.id,
      }),
    );
    expect(order.inventory_held).toBe(false);
    await orderRepo.delete(order.id);
  });

  it('rejects inconsistent financial totals and invalid foreign keys', async () => {
    await expect(
    db.query(
      `INSERT INTO orders (
        customer_id, grandma_id, order_type, subtotal, fee_amount, total_amount
      ) VALUES ($1, $2, 'regular', 100.00, 10.00, 99.00)`,
      [customer.id, grandma.id],
    ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
    db.query(
      `INSERT INTO orders (
        customer_id, grandma_id, order_type, subtotal, fee_amount, total_amount
      ) VALUES ($1, $2, 'regular', 100.00, 10.00, 110.00)`,
      [customer.id + 9_000_000, grandma.id],
    ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('stores product_name snapshot independently of later catalog renames', async () => {
    const orderRepo = db.getRepository(Order);
    const itemRepo = db.getRepository(OrderItem);
    const order = await orderRepo.save(
      baseOrder({
        customer_id: customer.id,
        grandma_id: grandma.id,
        payment_method_id: paymentMethod.id,
        address_id: address.id,
      }),
    );
    const snapshotName = product.name;
    const item = await itemRepo.save({
      order_id: order.id,
      product_id: product.id,
      product_name: snapshotName,
      quantity: '2',
      unit_price: '25.00',
    });
    await db.getRepository(Product).update(product.id, { name: 'اسم جديد بعد الطلب' });
    const reloaded = await itemRepo.findOneByOrFail({ id: item.id });
    expect(reloaded.product_name).toBe(snapshotName);
    expect(reloaded.product_name).toBe('منتج الطلب الأصلي');
    await itemRepo.delete(item.id);
    await orderRepo.delete(order.id);
  });

  it('rejects invalid order item references and quantity', async () => {
    const orderRepo = db.getRepository(Order);
    const order = await orderRepo.save(
      baseOrder({
        customer_id: customer.id,
        grandma_id: grandma.id,
      }),
    );
    await expect(
      db.query(
        `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price)
         VALUES ($1, $2, 'اسم', 0, 10.00)`,
        [order.id, product.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      db.query(
        `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price)
         VALUES ($1, $2, 'اسم', 1, 10.00)`,
        [order.id + 9_000_000, product.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await orderRepo.delete(order.id);
  });

  it('enforces one row per order on detail tables and valid enum on history', async () => {
    const orderRepo = db.getRepository(Order);
    const order = await orderRepo.save(
      baseOrder({
        customer_id: customer.id,
        grandma_id: grandma.id,
        order_type: 'shipping',
      }),
    );
    await db.getRepository(OrderShippingDetail).save({
      order_id: order.id,
      shipping_country_id: shippingCountry.id,
      recipient_city: 'بيروت',
      recipient_name: 'مستلم',
      recipient_phone: '+96171111111',
      recipient_address: 'عنوان',
      shipping_company_name: 'شركة شحن',
    });
    await expect(
      db.query(
        `INSERT INTO order_shipping_details (
          order_id, shipping_country_id, recipient_city, recipient_name,
          recipient_phone, recipient_address
        ) VALUES ($1, $2, 'ثاني', 'مكرر', '+96172222222', 'عنوان')`,
        [order.id, shippingCountry.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await db.getRepository(OrderEventDetail).save({
      order_id: order.id,
      event_type: 'birthday',
      event_date: '2026-12-01',
      event_time: '18:00:00',
      guests_count: 10,
      delivery_zone_id: zone.id,
      event_address: 'قاعة',
      contact_phone: customer.phone,
    });

    await db.getRepository(OrderGiftDetail).save({
      order_id: order.id,
      wrapping_type: 'كلاسيك',
      hide_sender: false,
    });

    const history = await db.getRepository(OrderStatusHistory).save({
      order_id: order.id,
      status: 'pending',
      changed_by: customer.id,
    });
    expect(history.status).toBe('pending');

    await expect(
      db.query(
        `INSERT INTO order_status_histories (order_id, status) VALUES ($1, 'rejected')`,
        [order.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await db.getRepository(OrderStatusHistory).delete(history.id);
    await db.getRepository(OrderGiftDetail).delete({ order_id: order.id });
    await db.getRepository(OrderEventDetail).delete({ order_id: order.id });
    await db.getRepository(OrderShippingDetail).delete({ order_id: order.id });
    await orderRepo.delete(order.id);
  });

  it('keeps address reference valid after soft-delete and blocks deleting referenced product', async () => {
    const orderRepo = db.getRepository(Order);
    const order = await orderRepo.save(
      baseOrder({
        customer_id: customer.id,
        grandma_id: grandma.id,
        address_id: address.id,
      }),
    );
    const item = await db.getRepository(OrderItem).save({
      order_id: order.id,
      product_id: product.id,
      product_name: product.name,
      quantity: '1',
      unit_price: '25.00',
    });

    await db.getRepository(Address).update(address.id, { deleted_at: new Date() });
    const linked = await orderRepo.findOneByOrFail({ id: order.id });
    expect(linked.address_id).toBe(address.id);

    await expect(db.getRepository(Product).delete(product.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );

    await db.getRepository(Address).update(address.id, { deleted_at: null });
    await db.getRepository(OrderItem).delete(item.id);
    await orderRepo.delete(order.id);
  });

  it('blocks deleting a customer referenced by an order', async () => {
    const orderRepo = db.getRepository(Order);
    const order = await orderRepo.save(
      baseOrder({
        customer_id: customer.id,
        grandma_id: grandma.id,
      }),
    );
    await expect(db.getRepository(User).delete(customer.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await orderRepo.delete(order.id);
  });

});

describeIsolatedReversibility('Orders migration reversibility (isolated database)', () => {
  it('rolls back the migration down and up without dropping parent tables', async () => {
    await withIsolatedMigrationDatabase(
      'orders',
      [User, Category, Season, Grandma, Product],
      async (isolatedDb) => {
      const category = await isolatedDb.getRepository(Category).save({
        name: `orders-rev-cat-${Date.now()}-${process.pid}`,
        status: 'active',
        allows_shipping: true,
      });
      const grandma = await isolatedDb.getRepository(Grandma).save({
        name: 'جدّة عزل الطلبات',
        status: 'active',
      });
      const product = await isolatedDb.getRepository(Product).save({
        name: 'منتج عزل',
        grandma_id: grandma.id,
        category_id: category.id,
        price: '25.00',
        sale_unit: 'كيلو',
        status: 'active',
        fulfillment_type: 'ready',
        stock: '10',
        allow_scheduling: false,
        channel_regular: true,
        channel_shipping: false,
        channel_event: false,
      });
      const customer = await isolatedDb.getRepository(User).save({
        role: UserRole.CUSTOMER,
        first_name: 'زبون',
        last_name: 'عزل',
        phone: uniqueTestPhone(),
        password_hash: 'hashed',
        status: UserStatus.ACTIVE,
      });

      const runner = isolatedDb.createQueryRunner();
      await runner.connect();
      const reviewsMigration = new CreateReviewsTable1796002000007();
      const paymentsMigration = new CreatePaymentTransactionsAndRefunds1796002000006();
      const migration = new CreateOrdersTables1796002000004();
      let tablesRestored = true;
      let dependentsRolledBack = false;
      try {
        await reviewsMigration.down(runner);
        await paymentsMigration.down(runner);
        dependentsRolledBack = true;
        await migration.down(runner);
        tablesRestored = false;
        for (const table of [
          'order_status_histories',
          'order_gift_details',
          'order_event_details',
          'order_shipping_details',
          'order_items',
          'orders',
        ]) {
          expect(
            (
              await isolatedDb.query<{ exists: boolean }[]>(
                `SELECT to_regclass('public.${table}') IS NOT NULL AS exists`,
              )
            )[0]?.exists,
          ).toBe(false);
        }

        expect(await isolatedDb.getRepository(Product).countBy({ id: product.id })).toBe(1);
        expect(await isolatedDb.getRepository(User).countBy({ id: customer.id })).toBe(1);

        await migration.up(runner);
        tablesRestored = true;

        expect(
          (
            await isolatedDb.query<{ exists: boolean }[]>(
              `SELECT to_regclass('public.orders') IS NOT NULL AS exists`,
            )
          )[0]?.exists,
        ).toBe(true);
      } finally {
        if (!tablesRestored) {
          await migration.up(runner);
        }
        if (dependentsRolledBack) {
          await paymentsMigration.up(runner);
          await reviewsMigration.up(runner);
        }
        await runner.release();
      }
    },
    );
  }, 120_000);
});