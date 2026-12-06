import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, In, QueryFailedError, type EntityManager } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { ConvertReviewsToOrderItems1796002000010 } from '../project/src/database/migrations/1796002000010-ConvertReviewsToOrderItems.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { DeliveryPeriod } from '../project/src/modules/delivery/entities/delivery-period.entity.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import { OrderItem } from '../project/src/modules/orders/entities/order-item.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import { OrderReviewEligibilityService } from '../project/src/modules/orders/order-review-eligibility.service.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { OrderReviewEligibility } from '../project/src/modules/reviews/order-review-eligibility.js';
import { ProductRatingsService } from '../project/src/modules/reviews/product-ratings.service.js';
import { Review } from '../project/src/modules/reviews/entities/review.entity.js';
import { ReviewsService } from '../project/src/modules/reviews/reviews.service.js';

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
  let secondProduct: Product;
  let customer: User;
  let zone: DeliveryZone;
  let address: Address;
  let paymentMethod: PaymentMethod;
  let deliveredOrder: Order;
  let deliveredItem: OrderItem;
  let reviewsService: ReviewsService;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        User,
        Address,
        City,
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
    secondProduct = await db.getRepository(Product).save({
      name: 'Ù…Ù†ØªØ¬ ØªÙ‚ÙŠÙŠÙ… Ø«Ø§Ù†ÙŠ',
      grandma_id: grandma.id,
      category_id: category.id,
      price: '30.00',
      sale_unit: 'ÙƒÙŠÙ„Ùˆ',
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
    zone = await createTestDeliveryZone(db, {
      name: `reviews-zone-${Date.now()}-${process.pid}`,
      fee: '5.00',
      isActive: true,
    });
    address = await createTestAddress(db, {
      user_id: customer.id,
      zone,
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
    reviewsService = new ReviewsService(db, new DatabaseOrderReviewEligibility());
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    await db.query(`DELETE FROM reviews WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id = $1))`, [customer.id]);
    await db.getRepository(Order).delete({ customer_id: customer.id });
    await db.getRepository(Address).delete({ user_id: customer.id });
    await db.getRepository(User).delete(customer.id);
    await db.getRepository(Product).delete(product.id);
    await db.getRepository(Product).delete(secondProduct.id);
    await db.getRepository(Grandma).delete(grandma.id);
    await db.getRepository(Category).delete(category.id);
    await db.getRepository(PaymentMethod).delete(paymentMethod.id);
    await db.getRepository(DeliveryZone).delete(zone.id);
    await db.destroy();
  });

  async function makeDeliveredOrder(productIds: number[]): Promise<{ order: Order; items: OrderItem[] }> {
    const order = await db.getRepository(Order).save({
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
    const items = await db.getRepository(OrderItem).save(productIds.map((productId) => ({
      order_id: order.id,
      product_id: productId,
      product_name: productId === product.id ? product.name : secondProduct.name,
      quantity: '1',
      unit_price: '25.00',
    })));
    await db.getRepository(OrderStatusHistory).save({
      order_id: order.id,
      status: 'delivered',
      changed_by: null,
      note: null,
      changed_at: new Date(Date.now() - 60_000),
    });
    return { order, items };
  }

  it('discovers the reviews migration in the migrations directory', () => {
    expect(migrationFileExists('1796002000007-CreateReviewsTable')).toBe(true);
    expect(migrationFileExists('1796002000010-ConvertReviewsToOrderItems')).toBe(true);
    const discoveryOptions = createDataSourceOptions((key) => ({
      NODE_ENV: 'test',
      DB_HOST: 'localhost',
      DB_USERNAME: 'test',
      DB_PASSWORD: '',
      DB_DATABASE: 'reviews_test',
    })[key], true);
    const migrations = discoveryOptions.migrations as string[];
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

  it('submits a subset and the remaining item in a later service transaction', async () => {
    const { order, items } = await makeDeliveredOrder([product.id, secondProduct.id]);
    const first = await reviewsService.submit(customer.id, order.id, [{ order_item_id: items[0]!.id, rating: 5 }]);
    const second = await reviewsService.submit(customer.id, order.id, [{ order_item_id: items[1]!.id, rating: 3 }]);

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0]).toMatchObject({ order_item_id: items[0]!.id, product_id: product.id, comment: null });
    expect(second[0]).toMatchObject({ order_item_id: items[1]!.id, product_id: secondProduct.id, comment: null });
    await db.getRepository(Review).delete({ order_item_id: In(items.map(({ id }) => id)) });
  });

  it('reads live eligibility from the owned order and its first delivered history entry', async () => {
    const { order, items } = await makeDeliveredOrder([product.id, secondProduct.id]);
    const firstDeliveredAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await db.getRepository(OrderStatusHistory).delete({ order_id: order.id });
    await db.getRepository(OrderStatusHistory).save([
      {
        order_id: order.id,
        status: 'delivered',
        changed_by: null,
        note: null,
        changed_at: firstDeliveredAt,
      },
      {
        order_id: order.id,
        status: 'delivered',
        changed_by: null,
        note: null,
        changed_at: new Date(firstDeliveredAt.getTime() + 60_000),
      },
    ]);
    const reader = new OrderReviewEligibilityService();
    const runner = db.createQueryRunner();
    await runner.connect();
    try {
      await runner.startTransaction();
      const eligibility = await reader.read(
        runner.manager,
        customer.id,
        order.id,
        [items[0]!.id, items[1]!.id, deliveredItem.id],
      );
      expect(eligibility).toEqual({
        status: 'delivered',
        firstDeliveredAt,
        items: [
          { id: items[0]!.id, product_id: product.id },
          { id: items[1]!.id, product_id: secondProduct.id },
        ],
      });

      await expect(
        reader.read(runner.manager, customer.id + 1, order.id, [items[0]!.id]),
      ).resolves.toBeNull();
      await expect(
        reader.read(runner.manager, customer.id, order.id + 1_000_000, [items[0]!.id]),
      ).resolves.toBeNull();
      await runner.rollbackTransaction();
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('allows exactly one overlapping concurrent batch and rolls back every losing-only item', async () => {
    const { order, items } = await makeDeliveredOrder([product.id, product.id, secondProduct.id]);
    const eligibility = synchronizedEligibility(2);
    const concurrentService = new ReviewsService(db, eligibility);
    const [left, right] = await Promise.allSettled([
      concurrentService.submit(customer.id, order.id, [
        { order_item_id: items[0]!.id, rating: 5 },
        { order_item_id: items[1]!.id, rating: 4 },
      ]),
      concurrentService.submit(customer.id, order.id, [
        { order_item_id: items[1]!.id, rating: 2 },
        { order_item_id: items[2]!.id, rating: 1 },
      ]),
    ]);

    const winners = [left, right].filter((result) => result.status === 'fulfilled');
    const losers = [left, right].filter((result) => result.status === 'rejected');
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(losers[0]).toMatchObject({ status: 'rejected', reason: { response: { code: 'REVIEW_ALREADY_EXISTS' } } });
    const persisted = await db.getRepository(Review).findBy({ order_item_id: In(items.map(({ id }) => id)) });
    const winnerIds = (winners[0] as PromiseFulfilledResult<Review[]>).value.map(({ order_item_id }) => order_item_id).sort((a, b) => a - b);
    expect(persisted.map(({ order_item_id }) => order_item_id).sort((a, b) => a - b)).toEqual(winnerIds);
    expect(persisted).toHaveLength(2);
    await db.getRepository(Review).delete({ order_item_id: In(items.map(({ id }) => id)) });
  });

  it('isolates product aggregates and uncommitted or rolled-back rows, and batches order-item reviews', async () => {
    const { order, items } = await makeDeliveredOrder([product.id, product.id, secondProduct.id]);
    const ratings = new ProductRatingsService(db.getRepository(Review));
    const runner = db.createQueryRunner();
    await runner.connect();
    try {
      await runner.startTransaction();
      await runner.manager.getRepository(Review).save([
        { order_item_id: items[0]!.id, product_id: product.id, rating: 5, published_at: new Date() },
        { order_item_id: items[2]!.id, product_id: secondProduct.id, rating: 2, published_at: new Date() },
      ]);
      expect(await ratings.ratingsFor([product.id, secondProduct.id])).toEqual(new Map());
      await runner.commitTransaction();

      expect(await ratings.ratingsFor([product.id, secondProduct.id])).toEqual(new Map([
        [product.id, 5],
        [secondProduct.id, 2],
      ]));
      const beforeRollback = await ratings.ratingsFor([product.id]);
      await runner.startTransaction();
      await runner.manager.getRepository(Review).save({
        order_item_id: items[1]!.id,
        product_id: product.id,
        rating: 1,
        published_at: new Date(),
      });
      expect(await ratings.ratingsFor([product.id])).toEqual(beforeRollback);
      await runner.rollbackTransaction();
      expect(await ratings.ratingsFor([product.id])).toEqual(beforeRollback);

      const byItem = await ratings.reviewsForOrderItems(items.map(({ id }) => id));
      expect([...byItem.keys()].sort((a, b) => a - b)).toEqual([items[0]!.id, items[2]!.id].sort((a, b) => a - b));
      expect(byItem.get(items[0]!.id)).toMatchObject({ order_item_id: String(items[0]!.id), product_id: String(product.id), rating: 5 });
      expect(await ratings.reviewsForOrderItems([])).toEqual(new Map());
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
    expect(await db.getRepository(Order).countBy({ id: order.id })).toBe(1);
  });
});

class DatabaseOrderReviewEligibility extends OrderReviewEligibility {
  async read(manager: EntityManager, customerId: number, orderId: number, itemIds: number[]) {
    const order = await manager.getRepository(Order).findOneBy({ id: orderId, customer_id: customerId });
    if (!order) return null;
    const items = await manager.getRepository(OrderItem).find({
      where: { order_id: orderId, id: In(itemIds) },
      select: { id: true, product_id: true },
    });
    const [history] = await manager.query(
      `SELECT MIN(changed_at) AS first_delivered_at FROM order_status_histories WHERE order_id = $1 AND status = 'delivered'`,
      [orderId],
    ) as [{ first_delivered_at: Date | null }];
    return {
      status: order.status,
      firstDeliveredAt: history?.first_delivered_at ? new Date(history.first_delivered_at) : null,
      items,
    };
  }
}

function synchronizedEligibility(participants: number): OrderReviewEligibility {
  let arrived = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const delegate = new DatabaseOrderReviewEligibility();
  return {
    read: async (manager, customerId, orderId, itemIds) => {
      const result = await delegate.read(manager, customerId, orderId, itemIds);
      arrived += 1;
      if (arrived === participants) release();
      await gate;
      return result;
    },
  } as OrderReviewEligibility;
}
