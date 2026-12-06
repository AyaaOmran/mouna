import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryFailedError } from 'typeorm';
import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { CreatePaymentTransactionsAndRefunds1796002000006 } from '../project/src/database/migrations/1796002000006-CreatePaymentTransactionsAndRefunds.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { DeliveryPeriod } from '../project/src/modules/delivery/entities/delivery-period.entity.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import { OrderItem } from '../project/src/modules/orders/entities/order-item.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { PaymentTransaction } from '../project/src/modules/payments/entities/payment-transaction.entity.js';
import { PaymentFlowService } from '../project/src/modules/payments/payment-flow.service.js';
import { PaymentGateway, type PaymentGatewayEvent, type PaymentGatewayRequest } from '../project/src/modules/payments/payment-gateway.js';
import { PaymentMethodsService } from '../project/src/modules/payments/payment-methods.service.js';
import { PaymentStatusService } from '../project/src/modules/payments/payment-status.service.js';
import { Refund } from '../project/src/modules/payments/entities/refund.entity.js';
import { SubscriptionPaymentService } from '../project/src/modules/subscriptions/subscription-payment.service.js';
import { OrderPaymentService } from '../project/src/modules/orders/order-payment.service.js';
import { SubscriptionActivationService } from '../project/src/modules/subscriptions/subscription-activation.service.js';
import { NotificationWriter } from '../project/src/modules/identity/notification-writer.service.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { Subscription } from '../project/src/modules/subscriptions/entities/subscription.entity.js';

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

describeDatabase('Payments database layer', () => {
  let db: DataSource;
  let category: Category;
  let grandma: Grandma;
  let product: Product;
  let boxProduct: Product;
  let season: Season;
  let plan: SubscriptionPlan;
  let customer: User;
  let admin: User;
  let zone: DeliveryZone;
  let address: Address;
  let paymentMethod: PaymentMethod;
  let order: Order;
  let subscription: Subscription;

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
        VoiceMessage,
        Product,
        Box,
        SubscriptionPlan,
        Subscription,
        Order,
        OrderItem,
        OrderStatusHistory,
        PaymentTransaction,
        Refund,
      ],
    });
    await db.initialize();

    category = await db.getRepository(Category).save({
      name: `pay-db-cat-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: true,
    });
    grandma = await db.getRepository(Grandma).save({
      name: 'جدّة المدفوعات',
      status: 'active',
    });
    product = await db.getRepository(Product).save({
      name: 'منتج دفع',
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
    boxProduct = await db.getRepository(Product).save({
      name: 'صندوق دفع',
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
      name: 'موسم دفع',
      start_date: '2026-01-01',
      end_date: '2026-03-31',
    });
    plan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id,
      season_id: season.id,
      box_id: boxProduct.id,
      plan_type: 'weekly',
      name: 'خطة دفع',
      price: '50.00',
      duration_days: 7,
      deliveries_count: 4,
      availability_status: 'active',
    });
    customer = await db.getRepository(User).save({
      role: UserRole.CUSTOMER,
      first_name: 'زبون',
      last_name: 'دفع',
      phone: `+9637${String(Date.now()).slice(-8)}`,
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
    admin = await db.getRepository(User).save({
      role: UserRole.ADMIN,
      first_name: 'مشرف',
      last_name: 'دفع',
      phone: `+9636${String(Date.now()).slice(-8)}`,
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
    zone = await createTestDeliveryZone(db, {
      name: `pay-zone-${Date.now()}-${process.pid}`,
      fee: '5.00',
      isActive: true,
    });
    address = await createTestAddress(db, {
      user_id: customer.id,
      zone,
      street: 'شارع الدفع',
      phone: customer.phone,
      is_default: true,
    });
    paymentMethod = await db.getRepository(PaymentMethod).save({
      name: `pay-method-${Date.now()}`,
      type: 'electronic',
      isActive: true,
    });

    order = await db.getRepository(Order).save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular',
      payment_method_id: paymentMethod.id,
      address_id: address.id,
      subtotal: '100.00',
      fee_amount: '10.00',
      total_amount: '110.00',
    });

    subscription = await db.getRepository(Subscription).save({
      plan_id: plan.id,
      customer_id: customer.id,
      address_id: address.id,
      status: 'pending_payment',
      start_date: '2026-02-01',
      subtotal: '50.00',
      fee_amount: '15.00',
      total_price: '65.00',
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    await db.query(`DELETE FROM refunds WHERE recorded_by = $1 OR order_id = $2 OR subscription_id = $3`, [
      admin.id,
      order.id,
      subscription.id,
    ]);
    await db.query(
      `DELETE FROM payment_transactions WHERE order_id = $1 OR subscription_id = $2`,
      [order.id, subscription.id],
    );
    await db.getRepository(Subscription).delete(subscription.id);
    await db.getRepository(Order).delete(order.id);
    await db.getRepository(SubscriptionPlan).delete(plan.id);
    await db.getRepository(Address).delete({ user_id: customer.id });
    await db.getRepository(User).delete([customer.id, admin.id]);
    await db.getRepository(Box).delete({ product_id: boxProduct.id });
    await db.getRepository(Product).delete([product.id, boxProduct.id]);
    await db.getRepository(Season).delete(season.id);
    await db.getRepository(Grandma).delete(grandma.id);
    await db.getRepository(Category).delete(category.id);
    await db.getRepository(PaymentMethod).delete(paymentMethod.id);
    await db.getRepository(DeliveryZone).delete(zone.id);
    await db.destroy();
  });

  it('discovers the payments migration in the migrations directory', () => {
    expect(
      migrationFileExists('1796002000006-CreatePaymentTransactionsAndRefunds'),
    ).toBe(true);
    const migrations = dataSource.options.migrations as string[];
    expect(migrations.join('/')).toMatch(/migrations[/\\]\*\.ts$/);
    expect(new CreatePaymentTransactionsAndRefunds1796002000006().name).toBe(
      'CreatePaymentTransactionsAndRefunds1796002000006',
    );
  });

  it('exposes payment_transactions and refunds columns, enums, checks, and constraints', async () => {
    const txColumns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'payment_transactions'
       ORDER BY ordinal_position`,
    );
    expect(txColumns.map((row) => row.column_name)).toEqual([
      'id',
      'order_id',
      'subscription_id',
      'payment_method_id',
      'gateway_reference',
      'amount',
      'status',
      'failure_reason',
      'created_at',
      'updated_at',
      'payment_url',
    ]);

    const refundColumns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'refunds'
       ORDER BY ordinal_position`,
    );
    expect(refundColumns.map((row) => row.column_name)).toEqual([
      'id',
      'order_id',
      'subscription_id',
      'amount',
      'reason',
      'recorded_by',
      'recorded_at',
    ]);
    expect(refundColumns.find((row) => row.column_name === 'created_at')).toBeUndefined();

    const gatewayRef = await db.query<
      { character_maximum_length: number | null; is_nullable: string }[]
    >(
      `SELECT character_maximum_length, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'payment_transactions'
         AND column_name = 'gateway_reference'`,
    );
    expect(gatewayRef[0]?.character_maximum_length).toBe(255);
    expect(gatewayRef[0]?.is_nullable).toBe('YES');

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace AND typname = 'payment_transaction_status'`,
    );
    expect(enums.map((row) => row.typname)).toEqual(['payment_transaction_status']);

    const txChecks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.payment_transactions'::regclass AND contype = 'c'`,
    );
    expect(txChecks.map((row) => row.conname)).toContain('chk_payment_transaction_parent');

    const refundChecks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.refunds'::regclass AND contype = 'c'`,
    );
    expect(refundChecks.map((row) => row.conname)).toEqual(
      expect.arrayContaining(['chk_refund_parent', 'chk_refund_amount']),
    );

    const uniques = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.payment_transactions'::regclass AND contype = 'u'`,
    );
    expect(uniques.map((row) => row.conname)).toContain(
      'UQ_payment_transactions_gateway_reference',
    );

    const nonPkIndexes = await db.query<{ indexname: string; tablename: string }[]>(
      `SELECT indexname, tablename FROM pg_indexes
       WHERE schemaname = 'public'
         AND tablename IN ('payment_transactions', 'refunds')
         AND indexname NOT LIKE '%_pkey'
         AND indexname NOT LIKE 'PK_%'
       ORDER BY tablename, indexname`,
    );
    const refundIndexes = nonPkIndexes.filter((row) => row.tablename === 'refunds');
    expect(refundIndexes).toHaveLength(0);
    const txIndexes = nonPkIndexes.filter((row) => row.tablename === 'payment_transactions');
    expect(txIndexes.map((row) => row.indexname)).toContain(
      'UQ_payment_transactions_gateway_reference',
    );
    expect(txIndexes).toHaveLength(1);
  });

  it('inserts a valid order-linked payment transaction', async () => {
    const tx = await db.getRepository(PaymentTransaction).save({
      order_id: order.id,
      subscription_id: null,
      payment_method_id: paymentMethod.id,
      amount: '110.00',
      status: 'pending',
    });
    expect(tx.status).toBe('pending');
    await db.getRepository(PaymentTransaction).delete(tx.id);
  });

  it('inserts a valid subscription-linked payment transaction', async () => {
    const tx = await db.getRepository(PaymentTransaction).save({
      order_id: null,
      subscription_id: subscription.id,
      payment_method_id: paymentMethod.id,
      amount: '65.00',
    });
    expect(tx.subscription_id).toBe(subscription.id);
    await db.getRepository(PaymentTransaction).delete(tx.id);
  });

  it('rejects payment transactions with invalid parent XOR and foreign keys', async () => {
    await expect(
      db.query(
        `INSERT INTO payment_transactions (payment_method_id, amount)
         VALUES ($1, 10.00)`,
        [paymentMethod.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO payment_transactions (order_id, subscription_id, payment_method_id, amount)
         VALUES ($1, $2, $3, 10.00)`,
        [order.id, subscription.id, paymentMethod.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO payment_transactions (order_id, payment_method_id, amount)
         VALUES ($1, $2, 10.00)`,
        [order.id + 9_000_000, paymentMethod.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO payment_transactions (subscription_id, payment_method_id, amount)
         VALUES ($1, $2, 10.00)`,
        [subscription.id + 9_000_000, paymentMethod.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO payment_transactions (order_id, payment_method_id, amount)
         VALUES ($1, $2, 10.00)`,
        [order.id, paymentMethod.id + 9_000_000],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('enforces gateway_reference uniqueness and allows multiple nulls', async () => {
    const ref = `gw-ref-${Date.now()}`;
    const first = await db.getRepository(PaymentTransaction).save({
      order_id: order.id,
      payment_method_id: paymentMethod.id,
      amount: '10.00',
      gateway_reference: ref,
    });
    await expect(
      db.getRepository(PaymentTransaction).save({
        order_id: order.id,
        payment_method_id: paymentMethod.id,
        amount: '11.00',
        gateway_reference: ref,
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);

    const nullA = await db.getRepository(PaymentTransaction).save({
      order_id: order.id,
      payment_method_id: paymentMethod.id,
      amount: '12.00',
      gateway_reference: null,
    });
    const nullB = await db.getRepository(PaymentTransaction).save({
      order_id: order.id,
      payment_method_id: paymentMethod.id,
      amount: '13.00',
      gateway_reference: null,
    });
    expect(nullA.gateway_reference).toBeNull();
    expect(nullB.gateway_reference).toBeNull();
    await db.getRepository(PaymentTransaction).delete([first.id, nullA.id, nullB.id]);
  });

  it('creates and resumes a persisted hosted payment session, clearing it on failure', async () => {
    await db.getRepository(Subscription).update({ id: subscription.id }, {
      payment_deadline: new Date(Date.now() + 60_000),
    });
    const requests: PaymentGatewayRequest[] = [];
    let verifiedEvent: PaymentGatewayEvent | null = null;
    const gateway: PaymentGateway = {
      async initiate(input) {
        requests.push(input);
        return {
          gatewayReference: `hosted-session-${input.transactionId}`,
          gatewayAction: { payment_url: `https://gateway.example.test/checkout/${input.transactionId}` },
        };
      },
      async verifyWebhook() {
        if (!verifiedEvent) throw new Error('test gateway event was not provided');
        return verifiedEvent;
      },
    };
    const paymentRepository = db.getRepository(PaymentTransaction);
    const service = new PaymentFlowService(
      db,
      paymentRepository,
      gateway,
      new PaymentMethodsService(db.getRepository(PaymentMethod)),
      new PaymentStatusService(paymentRepository, db.getRepository(Refund)),
      {} as OrderPaymentService,
      new SubscriptionPaymentService(),
      {} as SubscriptionActivationService,
      {} as NotificationWriter,
      new ConfigService({ PAYMENT_RETURN_URL: 'https://shop.example.test/payment-return?source=checkout' }),
    );

    const input = { payment_method_id: paymentMethod.id, subscription_id: subscription.id };
    const first = await service.initiate(customer.id, input);
    expect(typeof first.body.transaction.id).toBe('string');
    const paymentId = Number(first.body.transaction.id);
    const hostedUrl = `https://gateway.example.test/checkout/${paymentId}`;
    expect(first.resumed).toBe(false);
    expect(first.body).toMatchObject({
      transaction: {
        id: String(paymentId),
        order_id: null,
        subscription_id: String(subscription.id),
        payment_method_id: String(paymentMethod.id),
        status: 'pending',
      },
      payment_url: hostedUrl,
      gateway_action: { payment_url: hostedUrl },
    });
    expect(first.body.transaction.order_id).toBeNull();
    expect(first.body.transaction).not.toHaveProperty('payment_url');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.returnUrl).toBe(`https://shop.example.test/payment-return?source=checkout&payment_id=${paymentId}`);
    expect(await paymentRepository.findOneOrFail({
      where: { id: paymentId }, select: { id: true, status: true, payment_url: true },
    })).toMatchObject({ status: 'pending', payment_url: hostedUrl });

    const resumed = await service.initiate(customer.id, input);
    expect(resumed.resumed).toBe(true);
    expect(resumed.body.transaction.id).toBe(String(paymentId));
    expect(typeof resumed.body.transaction.id).toBe('string');
    expect(resumed.body.payment_url).toBe(hostedUrl);
    expect(resumed.body.gateway_action?.payment_url).toBe(hostedUrl);
    expect(requests).toHaveLength(1);

    verifiedEvent = { gatewayReference: `hosted-session-${paymentId}`, status: 'failed', failureReason: 'declined' };
    await service.webhook(Buffer.from('{}'), {});
    expect(await paymentRepository.findOneOrFail({
      where: { id: paymentId }, select: { id: true, status: true, payment_url: true },
    })).toMatchObject({ status: 'failed', payment_url: null });

    const retry = await service.initiate(customer.id, input);
    expect(retry.resumed).toBe(false);
    expect(typeof retry.body.transaction.id).toBe('string');
    expect(retry.body.transaction.id).not.toBe(String(paymentId));
    expect(retry.body.transaction.status).toBe('pending');
    expect(requests).toHaveLength(2);

    const noUrlSubscription = await db.getRepository(Subscription).save({
      plan_id: plan.id, customer_id: customer.id, address_id: address.id, status: 'pending_payment',
      start_date: '2026-02-01', subtotal: '50.00', fee_amount: '15.00', total_price: '65.00',
      payment_deadline: new Date(Date.now() + 60_000),
    });
    const lockedPayment = await paymentRepository.save({
      order_id: null, subscription_id: noUrlSubscription.id, payment_method_id: paymentMethod.id,
      amount: '65.00', status: 'pending', gateway_reference: `reconcile-${noUrlSubscription.id}`,
      payment_url: null, failure_reason: null,
    });
    await expect(service.initiate(customer.id, {
      payment_method_id: paymentMethod.id, subscription_id: noUrlSubscription.id,
    })).rejects.toBeInstanceOf(ConflictException);
    expect(requests).toHaveLength(2);
    expect(await paymentRepository.findOneOrFail({
      where: { id: lockedPayment.id }, select: { id: true, status: true, payment_url: true },
    })).toMatchObject({ status: 'pending', payment_url: null });
    await paymentRepository.delete(lockedPayment.id);
    await db.getRepository(Subscription).delete(noUrlSubscription.id);
  });

  it('rejects invalid payment transaction status enum values', async () => {
    await expect(
      db.query(
        `INSERT INTO payment_transactions (order_id, payment_method_id, amount, status)
         VALUES ($1, $2, 10.00, 'completed')`,
        [order.id, paymentMethod.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('inserts valid order-linked and subscription-linked refunds', async () => {
    const orderRefund = await db.getRepository(Refund).save({
      order_id: order.id,
      subscription_id: null,
      amount: '20.00',
      reason: 'إرجاع جزئي',
      recorded_by: admin.id,
      recorded_at: new Date('2026-03-01T12:00:00.000Z'),
    });
    expect(orderRefund.order_id).toBe(order.id);

    const subRefund = await db.getRepository(Refund).save({
      order_id: null,
      subscription_id: subscription.id,
      amount: '15.00',
      reason: 'إرجاع اشتراك',
      recorded_by: admin.id,
      recorded_at: new Date('2026-03-02T12:00:00.000Z'),
    });
    expect(subRefund.subscription_id).toBe(subscription.id);
    await db.getRepository(Refund).delete([orderRefund.id, subRefund.id]);
  });

  it('rejects refunds with invalid parent XOR, foreign keys, amount, and reason', async () => {
    await expect(
      db.query(
        `INSERT INTO refunds (amount, reason, recorded_by, recorded_at)
         VALUES (10.00, 'بدون هدف', $1, now())`,
        [admin.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO refunds (order_id, subscription_id, amount, reason, recorded_by, recorded_at)
         VALUES ($1, $2, 10.00, 'كلاهما', $3, now())`,
        [order.id, subscription.id, admin.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO refunds (order_id, amount, reason, recorded_by, recorded_at)
         VALUES ($1, 10.00, 'طلب غير موجود', $2, now())`,
        [order.id + 9_000_000, admin.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO refunds (subscription_id, amount, reason, recorded_by, recorded_at)
         VALUES ($1, 10.00, 'اشتراك غير موجود', $2, now())`,
        [subscription.id + 9_000_000, admin.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO refunds (order_id, amount, reason, recorded_by, recorded_at)
         VALUES ($1, 10.00, 'مستخدم غير موجود', $2, now())`,
        [order.id, admin.id + 9_000_000],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO refunds (order_id, amount, reason, recorded_by, recorded_at)
         VALUES ($1, 0, 'صفر', $2, now())`,
        [order.id, admin.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO refunds (order_id, amount, reason, recorded_by, recorded_at)
         VALUES ($1, -5.00, 'سالب', $2, now())`,
        [order.id, admin.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO refunds (order_id, amount, recorded_by, recorded_at)
         VALUES ($1, 10.00, $2, now())`,
        [order.id, admin.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });
});
