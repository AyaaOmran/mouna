import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryFailedError } from 'typeorm';
import { createDataSourceOptions } from '../src/database/database.config.js';
import dataSource from '../src/database/data-source.js';
import { ConvertReviewsToOrderItems1796002000010 } from '../src/database/migrations/1796002000010-ConvertReviewsToOrderItems.js';
import { Category } from '../src/modules/catalog/entities/category.entity.js';
import { Product } from '../src/modules/catalog/entities/product.entity.js';
import { Season } from '../src/modules/catalog/entities/season.entity.js';
import { DeliveryPeriod } from '../src/modules/delivery/entities/delivery-period.entity.js';
import { DeliveryZone } from '../src/modules/delivery/entities/delivery-zone.entity.js';
import { Grandma } from '../src/modules/grandmas/entities/grandma.entity.js';
import { Address } from '../src/modules/identity/entities/address.entity.js';
import { User, UserRole, UserStatus } from '../src/modules/identity/entities/user.entity.js';
import { OrderItem } from '../src/modules/orders/entities/order-item.entity.js';
import { OrderStatusHistory } from '../src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../src/modules/orders/entities/order.entity.js';
import { PaymentMethod } from '../src/modules/payments/entities/payment-method.entity.js';
import { Review } from '../src/modules/reviews/entities/review.entity.js';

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

describeDatabase('Reviews database layer', () => {
  let db: DataSource;
  let category: Category;
  let grandma: Grandma;
  let product: Product;
  let customer: User;
  let zone: DeliveryZone;
  let address: Address;
  let paymentMethod: PaymentMethod;
  let deliveredOrder: Order;
  let deliveredItem: OrderItem;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        User,
        Address,
        DeliveryZone,
        DeliveryPeriod,
        PaymentMethod,
        Category,
        Season,
        Grandma,
        Product,
        Order,
        OrderItem,
        OrderStatusHistory,
        Review,
      ],
    });
    await db.initialize();

    category = await db.getRepository(Category).save({
      name: `reviews-db-cat-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: true,
    });
    grandma = await db.getRepository(Grandma).save({
      name: 'جدّة التقييمات',
      status: 'active',
    });
    product = await db.getRepository(Product).save({
      name: 'منتج تقييم',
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
      last_name: 'تقييم',
      phone: `+9635${String(Date.now()).slice(-8)}`,
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
    zone = await db.getRepository(DeliveryZone).save({
      name: `reviews-zone-${Date.now()}-${process.pid}`,
      fee: '5.00',
      isActive: true,
    });
    address = await db.getRepository(Address).save({
      user_id: customer.id,
      delivery_zone_id: zone.id,
      city: 'دمشق',
      street: 'شارع التقييم',
      phone: customer.phone,
      is_default: true,
    });
    paymentMethod = await db.getRepository(PaymentMethod).save({
      name: `reviews-pay-${Date.now()}`,
      type: 'cash_on_delivery',
      isActive: true,
    });

    deliveredOrder = await db.getRepository(Order).save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular',
      status: 'delivered',
      payment_method_id: paymentMethod.id,
      address_id: address.id,
      subtotal: '100.00',
      fee_amount: '10.00',
      total_amount: '110.00',
    });
    deliveredItem = await db.getRepository(OrderItem).save({
      order_id: deliveredOrder.id,
      product_id: product.id,
      product_name: product.name,
      quantity: '2',
      unit_price: '25.00',
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    await db.query(`DELETE FROM reviews WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id = $1))`, [customer.id]);
    await db.getRepository(Order).delete({ customer_id: customer.id });
    await db.getRepository(Address).delete({ user_id: customer.id });
    await db.getRepository(User).delete(customer.id);
    await db.getRepository(Product).delete(product.id);
    await db.getRepository(Grandma).delete(grandma.id);
    await db.getRepository(Category).delete(category.id);
    await db.getRepository(PaymentMethod).delete(paymentMethod.id);
    await db.getRepository(DeliveryZone).delete(zone.id);
    await db.destroy();
  });

  it('discovers the reviews migration in the migrations directory', () => {
    expect(migrationFileExists('1796002000007-CreateReviewsTable')).toBe(true);
    expect(migrationFileExists('1796002000010-ConvertReviewsToOrderItems')).toBe(true);
    const migrations = dataSource.options.migrations as string[];
    expect(migrations.join('/')).toMatch(/migrations[/\\]\*\.ts$/);
    expect(ConvertReviewsToOrderItems1796002000010.name).toBe(
      'ConvertReviewsToOrderItems1796002000010',
    );
  });

  it('exposes reviews columns, types, nullability, timestamp defaults, and named constraints', async () => {
    const columns = await db.query<
      {
        column_name: string;
        data_type: string;
        is_nullable: string;
        column_default: string | null;
      }[]
    >(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'reviews'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'rating',
      'comment',
      'published_at',
      'created_at',
      'updated_at',
      'order_item_id',
      'product_id',
    ]);

    expect(columns.find((row) => row.column_name === 'rating')).toMatchObject({
      data_type: 'integer',
      is_nullable: 'NO',
    });
    expect(columns.find((row) => row.column_name === 'comment')).toMatchObject({
      data_type: 'text',
      is_nullable: 'YES',
    });
    expect(columns.find((row) => row.column_name === 'order_item_id')).toMatchObject({
      data_type: 'integer',
      is_nullable: 'NO',
    });
    expect(columns.find((row) => row.column_name === 'published_at')).toMatchObject({
      data_type: 'timestamp with time zone',
      is_nullable: 'NO',
      column_default: null,
    });

    const createdAt = columns.find((row) => row.column_name === 'created_at');
    const updatedAt = columns.find((row) => row.column_name === 'updated_at');
    expect(createdAt?.column_default).toMatch(/now\(\)/i);
    expect(updatedAt?.column_default).toMatch(/now\(\)/i);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.reviews'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_reviews']);

    const uniques = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.reviews'::regclass AND contype = 'u'`,
    );
    expect(uniques.map((row) => row.conname)).toEqual(['UQ_reviews_order_item_id']);

    const foreignKeys = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.reviews'::regclass AND contype = 'f'`,
    );
    expect(foreignKeys.map((row) => row.conname).sort()).toEqual(['FK_reviews_order_item', 'FK_reviews_product']);

    const checks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.reviews'::regclass AND contype = 'c'`,
    );
    expect(checks.map((row) => row.conname).sort()).toEqual(['CHK_reviews_comment_length', 'CHK_reviews_rating']);

    const nonPkIndexes = await db.query<{ indexname: string }[]>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'reviews'
         AND indexname NOT LIKE '%_pkey'
         AND indexname NOT LIKE 'PK_%'
       ORDER BY indexname`,
    );
    expect(nonPkIndexes.map((row) => row.indexname)).toEqual(['IDX_reviews_product_id', 'UQ_reviews_order_item_id']);
  });

  it('inserts a valid review linked to an existing delivered order', async () => {
    const publishedAt = new Date('2026-11-30T10:00:00.000Z');
    const review = await db.getRepository(Review).save({
      order_item_id: deliveredItem.id,
      product_id: product.id,
      rating: 5,
      comment: 'تجربة ممتازة',
      published_at: publishedAt,
    });
    expect(review.rating).toBe(5);
    expect(review.published_at.toISOString()).toBe(publishedAt.toISOString());
    await db.getRepository(Review).delete(review.id);
  });

  it('rejects a second review for the same order item', async () => {
    const publishedAt = new Date('2026-11-30T11:00:00.000Z');
    const first = await db.getRepository(Review).save({
      order_item_id: deliveredItem.id,
      product_id: product.id,
      rating: 4,
      published_at: publishedAt,
    });
    await expect(
      db.query(
        `INSERT INTO reviews (order_item_id, product_id, rating, published_at)
         VALUES ($1, $2, 3, $3)`,
        [deliveredItem.id, product.id, publishedAt],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await db.getRepository(Review).delete(first.id);
  });

  it('rejects reviews referencing a nonexistent order item or product', async () => {
    await expect(
      db.query(
        `INSERT INTO reviews (order_item_id, product_id, rating, published_at) VALUES ($1, $2, 5, now())`,
        [deliveredItem.id + 9_000_000, product.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      db.query(
        `INSERT INTO reviews (order_item_id, product_id, rating, published_at) VALUES ($1, $2, 5, now())`,
        [deliveredItem.id, product.id + 9_000_000],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('rejects ratings outside the 1–5 range', async () => {
    const orderRepo = db.getRepository(Order);
    const spareOrder = await orderRepo.save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular',
      status: 'delivered',
      subtotal: '50.00',
      fee_amount: '5.00',
      total_amount: '55.00',
    });
    const spareItem = await db.getRepository(OrderItem).save({
      order_id: spareOrder.id,
      product_id: product.id,
      product_name: product.name,
      quantity: '1',
      unit_price: '50.00',
    });
    const publishedAt = new Date('2026-11-30T12:00:00.000Z');

    await expect(
      db.query(
        `INSERT INTO reviews (order_item_id, product_id, rating, published_at) VALUES ($1, $2, 0, $3)`,
        [spareItem.id, product.id, publishedAt],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO reviews (order_item_id, product_id, rating, published_at) VALUES ($1, $2, 6, $3)`,
        [spareItem.id, product.id, publishedAt],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await orderRepo.delete(spareOrder.id);
  });

  it('restricts deleting an order that has a review', async () => {
    const orderRepo = db.getRepository(Order);
    const guardedOrder = await orderRepo.save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular',
      status: 'delivered',
      subtotal: '80.00',
      fee_amount: '8.00',
      total_amount: '88.00',
    });
    const guardedItem = await db.getRepository(OrderItem).save({
      order_id: guardedOrder.id,
      product_id: product.id,
      product_name: product.name,
      quantity: '1',
      unit_price: '80.00',
    });
    const review = await db.getRepository(Review).save({
      order_item_id: guardedItem.id,
      product_id: product.id,
      rating: 3,
      published_at: new Date('2026-11-30T13:00:00.000Z'),
    });

    await expect(db.getRepository(OrderItem).delete(guardedItem.id)).rejects.toBeInstanceOf(QueryFailedError);

    await db.getRepository(Review).delete(review.id);
    await orderRepo.delete(guardedOrder.id);
  });

  it('preserves the migrated review link and parent order rows', async () => {
    const [{ hasOrderItemColumn }] = await db.query(`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'reviews' AND column_name = 'order_item_id') AS "hasOrderItemColumn"`);
    expect(hasOrderItemColumn).toBe(true);
    expect(await db.getRepository(Order).countBy({ id: deliveredOrder.id })).toBe(1);
  });
});
