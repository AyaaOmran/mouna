import { BadRequestException, UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getQueueToken } from '@nestjs/bullmq';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import request from 'supertest';
import type { Queue } from 'bullmq';
import { DataSource, In } from 'typeorm';
import { getE2eDescribe } from './helpers/e2e-environment.js';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const previousPaymentEnvironment = vi.hoisted(() => {
  const previous = {
    paymentProvider: process.env.PAYMENT_PROVIDER,
    mockPaymentSecret: process.env.MOCK_PAYMENT_SECRET,
  };
  process.env.JWT_ACCESS_SECRET ??= '0123456789abcdef0123456789abcdef';
  process.env.REDIS_URL ??= 'redis://127.0.0.1:6379';
  process.env.SMS_PROVIDER ??= 'console';
  process.env.PUBLIC_WEB_ORIGIN ??= 'https://monat.example.test';
  process.env.PAYMENT_PROVIDER = 'mock';
  process.env.MOCK_PAYMENT_SECRET = 'test-mock-payment-secret-0123456789abcdef';
  return previous;
});

vi.mock('../project/src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Auth throttling is outside this suite'); }
  },
}));

import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../project/src/common/filters/http-exception.filter.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { ActivityLog } from '../project/src/modules/identity/entities/activity-log.entity.js';
import { Permission } from '../project/src/modules/identity/entities/permission.entity.js';
import { UserPermission } from '../project/src/modules/identity/entities/user-permission.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { SystemSetting } from '../project/src/modules/identity/entities/system-setting.entity.js';
import { User, UserRole } from '../project/src/modules/identity/entities/user.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestCity, createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { PaymentTransaction } from '../project/src/modules/payments/entities/payment-transaction.entity.js';
import { Refund } from '../project/src/modules/payments/entities/refund.entity.js';
import { PaymentMethodType } from '../project/src/modules/payments/enums/payment-method-type.enum.js';
import { PaymentGateway, UnconfiguredPaymentGateway, type PaymentGatewayEvent } from '../project/src/modules/payments/payment-gateway.js';
import { MockPaymentGateway } from '../project/src/modules/payments/mock-payment-gateway.js';
import { Notification, NotificationType } from '../project/src/modules/identity/entities/notification.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import { Subscription } from '../project/src/modules/subscriptions/entities/subscription.entity.js';
import { SubscriptionDelivery } from '../project/src/modules/subscriptions/entities/subscription-delivery.entity.js';
import { SubscriptionCancellationRequest } from '../project/src/modules/subscriptions/entities/subscription-cancellation-request.entity.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { SubscriptionActivationService } from '../project/src/modules/subscriptions/subscription-activation.service.js';
import { SubscriptionExpiryQueue } from '../project/src/modules/subscriptions/subscription-expiry-queue.service.js';
import { SubscriptionExpiryService } from '../project/src/modules/subscriptions/subscription-expiry.service.js';
import { AppModule } from '../project/src/app.module.js';
import { StoreDate } from '../project/src/common/store-date.service.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME);
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('Subscription creation E2E requires a configured _test database');
const describeDatabase = await getE2eDescribe(configured, {
  requiresRedis: true,
  suiteName: 'Subscription creation E2E',
});
const mockPaymentSecret = 'test-mock-payment-secret-0123456789abcdef';

class E2ePaymentGateway implements PaymentGateway {
  async initiate(request: { transactionId: number }) {
    return { gatewayReference: `e2e-${request.transactionId}`, gatewayAction: { test: true } };
  }

  async verifyWebhook(rawBody: Buffer, headers: Readonly<Record<string, string | string[] | undefined>>): Promise<PaymentGatewayEvent> {
    const signature = headers['x-e2e-signature'];
    const expected = createHmac('sha256', mockPaymentSecret).update(rawBody).digest();
    const supplied = typeof signature === 'string' && /^[a-f0-9]{64}$/i.test(signature)
      ? Buffer.from(signature, 'hex') : Buffer.alloc(0);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'invalid test signature' });
    }
    const payload = JSON.parse(rawBody.toString('utf8')) as PaymentGatewayEvent;
    if (!payload || typeof payload.gatewayReference !== 'string' || !['succeeded', 'failed'].includes(payload.status)) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'invalid test event' });
    }
    return payload;
  }
}

function signedE2eEvent(event: PaymentGatewayEvent): { rawBody: Buffer; headers: Record<string, string> } {
  const rawBody = Buffer.from(JSON.stringify(event));
  return {
    rawBody,
    headers: { 'x-e2e-signature': createHmac('sha256', mockPaymentSecret).update(rawBody).digest('hex') },
  };
}

function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

describeDatabase('Customer subscription creation and expiry with PostgreSQL and Redis', () => {
  let app: INestApplication;
  let db: DataSource;
  let queue: Queue;
  let customer: User;
  let otherCustomer: User;
  let admin: User;
  let grandma: Grandma;
  let category: Category;
  let product: Product;
  let box: Box;
  let plan: SubscriptionPlan;
  let unavailablePlan: SubscriptionPlan;
  let seasonalPlan: SubscriptionPlan;
  let zone: DeliveryZone;
  let inactiveZone: DeliveryZone;
  let address: Address;
  let foreignAddress: Address;
  let inactiveZoneAddress: Address;
  let electronicMethod: PaymentMethod;
  let cashMethod: PaymentMethod;
  let inactiveElectronicMethod: PaymentMethod;
  let settingBefore: SystemSetting | null = null;
  let settingCreated = false;
  const suffix = randomUUID().replaceAll('-', '');
  let customerToken: string;
  let otherCustomerToken: string;
  let adminToken: string;
  const createdOrderIds: number[] = [];

  const createBody = (overrides: Record<string, unknown> = {}) => ({
    plan_id: plan.id, address_id: address.id, start_date: addDays(app.get(StoreDate).today(), 1),
    payment_method_id: electronicMethod.id, ...overrides,
  });
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const grant = async (key: string) => {
    await db.getRepository(Permission).createQueryBuilder().insert().values({ key }).orIgnore().execute();
    const permission = await db.getRepository(Permission).findOneByOrFail({ key });
    await db.getRepository(UserPermission).save({ user_id: admin.id, permission_id: permission.id });
  };
  const createSubscription = async (overrides: Record<string, unknown> = {}) => {
    const response = await request(app.getHttpServer()).post('/api/v1/subscriptions')
      .set(auth(customerToken)).send(createBody(overrides)).expect(201);
    return response;
  };
  const createGatewayApp = async (gateway: PaymentGateway) => {
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentGateway).useValue(gateway);
    const module = await builder.compile();
    const testApp = module.createNestApplication({ rawBody: true });
    testApp.setGlobalPrefix('api/v1');
    testApp.useGlobalPipes(createValidationPipe());
    testApp.useGlobalFilters(new HttpExceptionFilter());
    await testApp.init();
    return testApp;
  };

  beforeAll(async () => {
    process.env.PAYMENT_PROVIDER = 'mock';
    process.env.MOCK_PAYMENT_SECRET = mockPaymentSecret;
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    db = app.get(DataSource);
    queue = app.get<Queue>(getQueueToken('payments'));

    const tokenFor = (id: number) => new JwtService().sign({ sub: id }, {
      secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'), algorithm: 'HS256',
    });
    const userValues = { first_name: 'اختبار', last_name: 'اشتراك', password_hash: 'fixture' };
    customer = await db.getRepository(User).save({ ...userValues, role: UserRole.CUSTOMER, phone: `c${suffix.slice(0, 19)}` });
    otherCustomer = await db.getRepository(User).save({ ...userValues, role: UserRole.CUSTOMER, phone: `o${suffix.slice(0, 19)}` });
    admin = await db.getRepository(User).save({ ...userValues, role: UserRole.ADMIN, phone: `a${suffix.slice(0, 19)}` });
    customerToken = tokenFor(customer.id);
    otherCustomerToken = tokenFor(otherCustomer.id);
    adminToken = tokenFor(admin.id);

    category = await db.getRepository(Category).save({ name: `sub-create-category-${suffix}`, status: 'active', allows_shipping: true });
    grandma = await db.getRepository(Grandma).save({ name: `sub-create-grandma-${suffix}`, status: 'active' });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id, category_id: category.id, season_id: null, name: `sub-create-box-${suffix}`,
      price: '99.00', sale_unit: 'صندوق', status: 'active', fulfillment_type: 'ready', stock: '5',
      allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false,
    });
    box = await db.getRepository(Box).save({ product_id: product.id, voice_message_id: null });
    plan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id, season_id: null, box_id: box.product_id, plan_type: 'weekly', name: `sub-create-plan-${suffix}`,
      image_url: null, price: '12.35', duration_days: 21, deliveries_count: 3, availability_status: 'active',
    });
    unavailablePlan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id, season_id: null, box_id: box.product_id, plan_type: 'weekly', name: `sub-create-hidden-${suffix}`,
      image_url: null, price: '12.35', duration_days: 21, deliveries_count: 3, availability_status: 'unavailable',
    });
    const city = await createTestCity(db, `sub-create-city-${suffix}`);
    zone = await createTestDeliveryZone(db, {
      name: `sub-create-zone-${suffix}`,
      fee: '0.75',
      isActive: true,
      cityId: city.id,
    });
    inactiveZone = await createTestDeliveryZone(db, {
      name: `sub-create-inactive-zone-${suffix}`,
      fee: '1.00',
      isActive: false,
      cityId: city.id,
    });
    address = await createTestAddress(db, {
      user_id: customer.id, zone, city: 'Test city', street: 'Test street', phone: customer.phone, is_default: true,
    });
    foreignAddress = await createTestAddress(db, {
      user_id: otherCustomer.id, zone, city: 'Other city', street: 'Other street', phone: otherCustomer.phone,
      is_default: true,
    });
    inactiveZoneAddress = await createTestAddress(db, {
      user_id: customer.id, zone: inactiveZone, city: 'Test city', street: 'Inactive zone street',
      phone: customer.phone, is_default: false,
    });
    electronicMethod = await db.getRepository(PaymentMethod).save({ name: `sub-create-electronic-${suffix}`, type: PaymentMethodType.Electronic, isActive: true });
    cashMethod = await db.getRepository(PaymentMethod).save({ name: `sub-create-cash-${suffix}`, type: PaymentMethodType.CashOnDelivery, isActive: true });
    inactiveElectronicMethod = await db.getRepository(PaymentMethod).save({ name: `sub-create-disabled-${suffix}`, type: PaymentMethodType.Electronic, isActive: false });

    const settings = db.getRepository(SystemSetting);
    settingBefore = await settings.findOneBy({ id: 1 });
    if (!settingBefore) {
      await settings.save({ id: 1, platform_name: `sub-test-${suffix}`, currency: 'SYP', payment_deadline_minutes: 60, commission_rate: null });
      settingCreated = true;
    } else {
      await settings.update({ id: 1 }, { payment_deadline_minutes: 60 });
    }
  }, 30000);

  afterAll(async () => {
    if (db?.isInitialized) {
      try {
        const fixtureCustomerIds = [customer?.id, otherCustomer?.id].filter((id): id is number => typeof id === 'number');
        const fixtureSubscriptions = fixtureCustomerIds.length
          ? await db.getRepository(Subscription).findBy({ customer_id: In(fixtureCustomerIds) }) : [];
        const fixtureSubscriptionIds = fixtureSubscriptions.map(({ id }) => id);
        for (const id of fixtureSubscriptionIds) {
          const job = await queue?.getJob(`expire-subscription-${id}`);
          if (job) await job.remove();
        }
        if (fixtureSubscriptionIds.length) {
          await db.getRepository(Refund).delete({ subscription_id: In(fixtureSubscriptionIds) });
          await db.getRepository(PaymentTransaction).delete({ subscription_id: In(fixtureSubscriptionIds) });
          await db.getRepository(SubscriptionDelivery).delete({ subscription_id: In(fixtureSubscriptionIds) });
          await db.getRepository(SubscriptionCancellationRequest).delete({ subscription_id: In(fixtureSubscriptionIds) });
          await db.getRepository(Subscription).delete(fixtureSubscriptionIds);
        }
        if (createdOrderIds.length) {
          await db.getRepository(PaymentTransaction).delete({ order_id: In(createdOrderIds) });
          await db.getRepository(OrderStatusHistory).delete({ order_id: In(createdOrderIds) });
          await db.getRepository(Order).delete(createdOrderIds);
        }
        if (address) await db.getRepository(Address).delete(address.id);
        if (foreignAddress) await db.getRepository(Address).delete(foreignAddress.id);
        if (inactiveZoneAddress) await db.getRepository(Address).delete(inactiveZoneAddress.id);
        if (electronicMethod) await db.getRepository(PaymentMethod).delete(electronicMethod.id);
        if (cashMethod) await db.getRepository(PaymentMethod).delete(cashMethod.id);
        if (inactiveElectronicMethod) await db.getRepository(PaymentMethod).delete(inactiveElectronicMethod.id);
        if (zone) await db.getRepository(DeliveryZone).delete(zone.id);
        if (inactiveZone) await db.getRepository(DeliveryZone).delete(inactiveZone.id);
        if (plan) await db.getRepository(SubscriptionPlan).delete(plan.id);
        if (unavailablePlan) await db.getRepository(SubscriptionPlan).delete(unavailablePlan.id);
      if (seasonalPlan) await db.getRepository(SubscriptionPlan).delete(seasonalPlan.id);
        if (box) await db.getRepository(Box).delete(box.product_id);
        if (product) await db.getRepository(Product).delete(product.id);
        if (grandma) await db.getRepository(Grandma).delete(grandma.id);
        if (category) await db.getRepository(Category).delete(category.id);
        if (admin) await db.getRepository(UserPermission).delete({ user_id: admin.id });
        if (customer) await db.getRepository(User).delete(customer.id);
        if (otherCustomer) await db.getRepository(User).delete(otherCustomer.id);
        if (admin) await db.getRepository(ActivityLog).delete({ user_id: admin.id });
        if (admin) await db.getRepository(User).delete(admin.id);
      } finally {
        if (settingCreated) await db.getRepository(SystemSetting).delete({ id: 1 });
        else if (settingBefore) await db.getRepository(SystemSetting).save(settingBefore);
      }
    }
    if (app) await app.close();
    if (previousPaymentEnvironment.paymentProvider === undefined) delete process.env.PAYMENT_PROVIDER;
    else process.env.PAYMENT_PROVIDER = previousPaymentEnvironment.paymentProvider;
    if (previousPaymentEnvironment.mockPaymentSecret === undefined) delete process.env.MOCK_PAYMENT_SECRET;
    else process.env.MOCK_PAYMENT_SECRET = previousPaymentEnvironment.mockPaymentSecret;
  }, 30000);

  it('validates checkout ownership, date, address, zone, and payment method; snapshots money and schedules recovery', async () => {
    const server = app.getHttpServer();
    const body = createBody();
    await request(server).post('/api/v1/subscriptions').send(body).expect(401);
    await request(server).post('/api/v1/subscriptions').set(auth(adminToken)).send(body).expect(403);
    await request(server).post('/api/v1/subscriptions').set(auth(otherCustomerToken))
      .send({ ...body, address_id: address.id }).expect(404);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, address_id: foreignAddress.id }).expect(404);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, plan_id: 2147483647 }).expect(404);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, plan_id: unavailablePlan.id }).expect(404);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, address_id: 2147483647 }).expect(404);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, address_id: inactiveZoneAddress.id }).expect(422);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, start_date: addDays(app.get(StoreDate).today(), -1) }).expect(422);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, start_date: '2026-02-30' }).expect(422);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken)).send({}).expect(422);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, payment_method_id: cashMethod.id }).expect(422);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, payment_method_id: inactiveElectronicMethod.id }).expect(422);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, payment_method_id: 2147483647 }).expect(422);
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send({ ...body, payment_method_id: null }).expect(422);

    const before = Date.now();
    const response = await request(server).post('/api/v1/subscriptions').set(auth(customerToken)).send(body).expect(201);
    const id = Number(response.body.id);
    expect(typeof response.body.id).toBe('string');
    expect(response.body.id).toBe(String(id));
    expect(typeof response.body.customer_id).toBe('string');
    const deadline = new Date(response.body.payment_deadline as string).getTime();
    expect(deadline).toBeGreaterThanOrEqual(before + 60 * 60_000 - 2_000);
    expect(deadline).toBeLessThanOrEqual(Date.now() + 60 * 60_000 + 2_000);
    expect(response.body).toMatchObject({
      customer_id: String(customer.id), status: 'pending_payment', start_date: body.start_date, end_date: null,
      payment_method: { id: String(electronicMethod.id), type: 'electronic', is_active: true },
      subtotal: 12.35, fee_amount: 2.25, total_price: 14.6,
    });
    expect(response.body.plan.box.category).not.toHaveProperty('allows_shipping');
    const stored = await db.getRepository(Subscription).findOneByOrFail({ id });
    expect(stored).toMatchObject({ subtotal: '12.35', fee_amount: '2.25', total_price: '14.60', status: 'pending_payment' });
    expect(stored.payment_deadline?.getTime()).toBe(deadline);
    await db.getRepository(SubscriptionPlan).update({ id: plan.id }, { price: '98.76' });
    await db.getRepository(DeliveryZone).update({ id: zone.id }, { fee: '9.99' });
    expect(await db.getRepository(Subscription).findOneByOrFail({ id }))
      .toMatchObject({ subtotal: '12.35', fee_amount: '2.25', total_price: '14.60' });
    await db.getRepository(SubscriptionPlan).update({ id: plan.id }, { price: '12.35' });
    await db.getRepository(DeliveryZone).update({ id: zone.id }, { fee: '0.75' });

    expect(await queue.getJobScheduler('expire-sweep')).toMatchObject({ name: 'expire-sweep', every: 300_000 });
    const scheduled = await queue.getJob(`expire-subscription-${id}`);
    expect(scheduled?.data).toEqual({ subscriptionId: id });
    expect(scheduled?.opts.delay).toBeGreaterThan(0);
    await scheduled?.remove();
    await app.get(SubscriptionExpiryQueue).sweep();
    expect(await queue.getJob(`expire-subscription-${id}`)).toBeTruthy();

    const noMethodResponse = await request(server).post('/api/v1/subscriptions').set(auth(customerToken))
      .send(createBody({ payment_method_id: undefined })).expect(201);
    expect(noMethodResponse.body.payment_method).toBeNull();

    const settings = db.getRepository(SystemSetting);
    await settings.update({ id: 1 }, { payment_deadline_minutes: null });
    const countBefore = await db.getRepository(Subscription).countBy({ customer_id: customer.id });
    await request(server).post('/api/v1/subscriptions').set(auth(customerToken)).send(createBody()).expect(503);
    expect(await db.getRepository(Subscription).countBy({ customer_id: customer.id })).toBe(countBefore);
    await settings.update({ id: 1 }, { payment_deadline_minutes: 60 });
  });

  it('initiates mock payments for owned subscriptions and orders, activates parents, and rejects invalid or replayed requests', async () => {
    const server = app.getHttpServer();
    const subscriptionResponse = await createSubscription();
    const subscriptionId = Number(subscriptionResponse.body.id);
    const body = { payment_method_id: electronicMethod.id, subscription_id: subscriptionId };
    await request(server).post('/api/v1/payments').send(body).expect(401);
    await request(server).post('/api/v1/payments').set(auth(adminToken)).send(body).expect(403);
    await request(server).post('/api/v1/payments').set(auth(customerToken)).send({ payment_method_id: electronicMethod.id }).expect(422);
    await request(server).post('/api/v1/payments').set(auth(customerToken)).send({
      payment_method_id: electronicMethod.id, subscription_id: subscriptionId, order_id: 1,
    }).expect(422);
    await request(server).post('/api/v1/payments').set(auth(customerToken)).send({ payment_method_id: cashMethod.id, subscription_id: subscriptionId }).expect(422);
    await request(server).post('/api/v1/payments').set(auth(customerToken)).send({ payment_method_id: inactiveElectronicMethod.id, subscription_id: subscriptionId }).expect(422);
    await request(server).post('/api/v1/payments').set(auth(otherCustomerToken)).send(body).expect(404);

    const response = await request(server).post('/api/v1/payments').set(auth(customerToken)).send(body).expect(200);
    expect(response.body).toMatchObject({
      transaction: {
        subscription_id: String(subscriptionId),
        order_id: null,
        payment_method_id: String(electronicMethod.id),
        amount: 14.6,
        status: 'succeeded',
      },
      gateway_action: { mock: true },
    });
    expect(typeof response.body.transaction.id).toBe('string');
    const paymentId = Number(response.body.transaction.id);
    const payment = await db.getRepository(PaymentTransaction).findOneByOrFail({ id: paymentId });
    expect(payment.gateway_reference).toBe(`mock-${paymentId}`);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: subscriptionId })).status).toBe('active');
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: subscriptionId })).toBe(3);
    expect(await db.getRepository(Notification).countBy({ subscription_id: subscriptionId, type: NotificationType.SUBSCRIPTION_ACTIVATED })).toBe(1);
    await request(server).post('/api/v1/payments').set(auth(customerToken)).send(body).expect(409);

    const concurrentSubscription = await createSubscription();
    const concurrentId = Number(concurrentSubscription.body.id);
    const concurrentPayments = await Promise.all([
      request(server).post('/api/v1/payments').set(auth(customerToken)).send({ payment_method_id: electronicMethod.id, subscription_id: concurrentId }),
      request(server).post('/api/v1/payments').set(auth(customerToken)).send({ payment_method_id: electronicMethod.id, subscription_id: concurrentId }),
    ]);
    expect(concurrentPayments.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await db.getRepository(PaymentTransaction).countBy({ subscription_id: concurrentId, status: 'succeeded' })).toBe(1);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: concurrentId })).status).toBe('active');

    const mockGateway = app.get(PaymentGateway);
    expect(mockGateway).toBeInstanceOf(MockPaymentGateway);
    const replay = (mockGateway as MockPaymentGateway).signedSuccess(payment.gateway_reference!);
    await request(server).post('/api/v1/payments/webhook').set(replay.headers).set('Content-Type', 'application/json')
      .send(replay.rawBody.toString("utf8")).expect(200);
    await request(server).post('/api/v1/payments/webhook').send({ gateway_reference: payment.gateway_reference, status: 'succeeded' }).expect(401);
    await request(server).post('/api/v1/payments/webhook').set('x-mock-signature', 'bad-signature')
      .send({ gateway_reference: payment.gateway_reference, status: 'succeeded' }).expect(401);
    const unknownReplay = (mockGateway as MockPaymentGateway).signedSuccess('mock-2147483647');
    await request(server).post('/api/v1/payments/webhook').set(unknownReplay.headers).set('Content-Type', 'application/json')
      .send(unknownReplay.rawBody.toString("utf8")).expect(400);
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: subscriptionId })).toBe(3);
    expect(await db.getRepository(Notification).countBy({ subscription_id: subscriptionId, type: NotificationType.SUBSCRIPTION_ACTIVATED })).toBe(1);

    const foreignSubscription = await request(server).post('/api/v1/subscriptions').set(auth(otherCustomerToken))
      .send({ ...createBody(), address_id: foreignAddress.id }).expect(201);
    await request(server).post('/api/v1/payments').set(auth(customerToken)).send({
      payment_method_id: electronicMethod.id, subscription_id: Number(foreignSubscription.body.id),
    }).expect(404);

    const order = await db.getRepository(Order).save({
      customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'pending',
      payment_status: 'unpaid', payment_method_id: electronicMethod.id, address_id: address.id,
      delivery_date: null, delivery_period_id: null, prepare_start_date: null,
      subtotal: '25.00', fee_amount: '0.00', total_amount: '25.00',
      customer_notes: null, delivery_responsible_note: null, cancel_reason: null, inventory_held: false,
    });
    createdOrderIds.push(order.id);
    await request(server).post('/api/v1/payments').set(auth(otherCustomerToken)).send({
      payment_method_id: electronicMethod.id, order_id: order.id,
    }).expect(404);
    const orderResponse = await request(server).post('/api/v1/payments').set(auth(customerToken)).send({
      payment_method_id: electronicMethod.id, order_id: order.id,
    }).expect(200);
    expect(orderResponse.body.transaction).toMatchObject({
      order_id: String(order.id),
      subscription_id: null,
      payment_method_id: String(electronicMethod.id),
      amount: 25,
      status: 'succeeded',
    });
    expect(typeof orderResponse.body.transaction.id).toBe('string');
    expect(await db.getRepository(Order).findOneByOrFail({ id: order.id })).toMatchObject({ status: 'confirmed', payment_status: 'paid' });
    expect(await db.getRepository(OrderStatusHistory).countBy({ order_id: order.id, status: 'confirmed' })).toBe(1);
    expect(await db.getRepository(Notification).countBy({ order_id: order.id, type: NotificationType.ORDER_STATUS_CHANGED })).toBe(1);
    await request(server).post('/api/v1/payments').set(auth(customerToken)).send({
      payment_method_id: electronicMethod.id, order_id: order.id,
    }).expect(409);
  });

  it('rejects an electronic payment for a pending unpaid cash order', async () => {
    const cashOrder = await db.getRepository(Order).save({
      customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'pending',
      payment_status: 'unpaid', payment_method_id: cashMethod.id, address_id: address.id,
      delivery_date: null, delivery_period_id: null, prepare_start_date: null,
      subtotal: '25.00', fee_amount: '0.00', total_amount: '25.00',
      customer_notes: null, delivery_responsible_note: null, cancel_reason: null, inventory_held: false,
    });
    createdOrderIds.push(cashOrder.id);

    const response = await request(app.getHttpServer()).post('/api/v1/payments').set(auth(customerToken)).send({
      payment_method_id: electronicMethod.id, order_id: cashOrder.id,
    }).expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
    expect(await db.getRepository(PaymentTransaction).countBy({ order_id: cashOrder.id })).toBe(0);
    expect(await db.getRepository(Order).findOneByOrFail({ id: cashOrder.id })).toMatchObject({
      status: 'pending',
      payment_status: 'unpaid',
    });
  });

  it('keeps unconfigured payments fail-closed and handles failed, late, racing, and rolled-back webhook events', async () => {
    const unavailableSubscription = await createSubscription();
    const unavailableId = Number(unavailableSubscription.body.id);
    const unavailableGatewayApp = await createGatewayApp(new UnconfiguredPaymentGateway());
    try {
      const before = await db.getRepository(PaymentTransaction).countBy({ subscription_id: unavailableId });
      await request(unavailableGatewayApp.getHttpServer()).post('/api/v1/payments').set(auth(customerToken))
        .send({ payment_method_id: electronicMethod.id, subscription_id: unavailableId }).expect(503);
      expect(await db.getRepository(PaymentTransaction).countBy({ subscription_id: unavailableId })).toBe(before);
    } finally {
      await unavailableGatewayApp.close();
    }

    const gatewayApp = await createGatewayApp(new E2ePaymentGateway());
    try {
      const failedSubscription = await createSubscription();
      const failedId = Number(failedSubscription.body.id);
      const pendingResponse = await request(gatewayApp.getHttpServer()).post('/api/v1/payments').set(auth(customerToken))
        .send({ payment_method_id: electronicMethod.id, subscription_id: failedId }).expect(201);
      expect(pendingResponse.body.transaction.status).toBe('pending');
      expect(typeof pendingResponse.body.transaction.id).toBe('string');
      const pendingPayment = await db.getRepository(PaymentTransaction).findOneByOrFail({
        id: Number(pendingResponse.body.transaction.id),
      });
      await request(gatewayApp.getHttpServer()).post('/api/v1/payments').set(auth(customerToken))
        .send({ payment_method_id: electronicMethod.id, subscription_id: failedId }).expect(409);
      const failedEvent = signedE2eEvent({ gatewayReference: pendingPayment.gateway_reference!, status: 'failed', amount: pendingPayment.amount, failureReason: 'declined' });
      await request(gatewayApp.getHttpServer()).post('/api/v1/payments/webhook').set(failedEvent.headers)
        .set('Content-Type', 'application/json').send(failedEvent.rawBody.toString("utf8")).expect(200);
      expect((await db.getRepository(PaymentTransaction).findOneByOrFail({ id: pendingPayment.id })).status).toBe('failed');
      expect((await db.getRepository(Subscription).findOneByOrFail({ id: failedId })).status).toBe('pending_payment');
      await request(gatewayApp.getHttpServer()).post('/api/v1/payments/webhook').set(failedEvent.headers)
        .set('Content-Type', 'application/json').send(failedEvent.rawBody.toString("utf8")).expect(200);
      const lateSuccessAfterFailure = signedE2eEvent({ gatewayReference: pendingPayment.gateway_reference!, status: 'succeeded', amount: pendingPayment.amount });
      await request(gatewayApp.getHttpServer()).post('/api/v1/payments/webhook').set(lateSuccessAfterFailure.headers)
        .set('Content-Type', 'application/json').send(lateSuccessAfterFailure.rawBody.toString("utf8")).expect(400);
      expect((await db.getRepository(PaymentTransaction).findOneByOrFail({ id: pendingPayment.id })).status).toBe('failed');

      const lateSubscription = await createSubscription();
      const lateId = Number(lateSubscription.body.id);
      const lateResponse = await request(gatewayApp.getHttpServer()).post('/api/v1/payments').set(auth(customerToken))
        .send({ payment_method_id: electronicMethod.id, subscription_id: lateId }).expect(201);
      expect(typeof lateResponse.body.transaction.id).toBe('string');
      const latePayment = await db.getRepository(PaymentTransaction).findOneByOrFail({
        id: Number(lateResponse.body.transaction.id),
      });
      await db.getRepository(Subscription).update({ id: lateId }, { payment_deadline: new Date(Date.now() - 1000) });
      const expiry = gatewayApp.get(SubscriptionExpiryService);
      const lateEvent = signedE2eEvent({ gatewayReference: latePayment.gateway_reference!, status: 'succeeded', amount: latePayment.amount });
      const [expired, lateWebhook] = await Promise.all([
        expiry.expire(lateId),
        request(gatewayApp.getHttpServer()).post('/api/v1/payments/webhook').set(lateEvent.headers)
          .set('Content-Type', 'application/json').send(lateEvent.rawBody.toString("utf8")),
      ]);
      expect(lateWebhook.status).toBe(200);
      expect([true, false]).toContain(expired);
      expect((await db.getRepository(Subscription).findOneByOrFail({ id: lateId })).status).toBe('cancelled');
      expect((await db.getRepository(PaymentTransaction).findOneByOrFail({ id: latePayment.id })).status).toBe('succeeded');
      expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: lateId })).toBe(0);
      expect(await db.getRepository(Notification).countBy({ subscription_id: lateId, type: NotificationType.SUBSCRIPTION_ACTIVATED })).toBe(0);

      const rollbackSubscription = await createSubscription();
      const rollbackId = Number(rollbackSubscription.body.id);
      const rollbackResponse = await request(gatewayApp.getHttpServer()).post('/api/v1/payments').set(auth(customerToken))
        .send({ payment_method_id: electronicMethod.id, subscription_id: rollbackId }).expect(201);
      expect(typeof rollbackResponse.body.transaction.id).toBe('string');
      const rollbackPayment = await db.getRepository(PaymentTransaction).findOneByOrFail({
        id: Number(rollbackResponse.body.transaction.id),
      });
      const triggerSuffix = suffix.replaceAll('-', '');
      const triggerName = `fail_payment_notification_${triggerSuffix}`;
      const functionName = `fail_payment_notification_fn_${triggerSuffix}`;
      await db.query(`CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.subscription_id = ${rollbackId} THEN RAISE EXCEPTION 'test payment notification failure'; END IF; RETURN NEW; END; $$`);
      await db.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "notifications" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
      try {
        const rollbackEvent = signedE2eEvent({ gatewayReference: rollbackPayment.gateway_reference!, status: 'succeeded', amount: rollbackPayment.amount });
        await request(gatewayApp.getHttpServer()).post('/api/v1/payments/webhook').set(rollbackEvent.headers)
          .set('Content-Type', 'application/json').send(rollbackEvent.rawBody.toString("utf8")).expect(500);
        expect((await db.getRepository(PaymentTransaction).findOneByOrFail({ id: rollbackPayment.id })).status).toBe('pending');
        expect((await db.getRepository(Subscription).findOneByOrFail({ id: rollbackId })).status).toBe('pending_payment');
        expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: rollbackId })).toBe(0);
        expect(await db.getRepository(Notification).countBy({ subscription_id: rollbackId })).toBe(0);
      } finally {
        await db.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON "notifications"`);
        await db.query(`DROP FUNCTION IF EXISTS "${functionName}"()`);
      }
    } finally {
      await gatewayApp.close();
    }
  });

  it('serves only owned order and subscription payment transactions through the real JWT guard', async () => {
    const server = app.getHttpServer();
    const subscriptionResponse = await createSubscription();
    const subscriptionId = Number(subscriptionResponse.body.id);
    const subscriptionPayment = await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: subscriptionId, payment_method_id: electronicMethod.id,
      gateway_reference: `status-subscription-${suffix}`, amount: '14.60', status: 'pending', failure_reason: null,
    });

    const order = await db.getRepository(Order).save({
      customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'pending',
      payment_status: 'unpaid', payment_method_id: electronicMethod.id, address_id: address.id,
      delivery_date: null, delivery_period_id: null, prepare_start_date: null,
      subtotal: '25.00', fee_amount: '0.00', total_amount: '25.00',
      customer_notes: null, delivery_responsible_note: null, cancel_reason: null, inventory_held: false,
    });
    createdOrderIds.push(order.id);
    const orderPayment = await db.getRepository(PaymentTransaction).save({
      order_id: order.id, subscription_id: null, payment_method_id: electronicMethod.id,
      gateway_reference: `status-order-${suffix}`, amount: '25.00', status: 'failed', failure_reason: 'test failure',
    });

    await request(server).get(`/api/v1/payments/${orderPayment.id}`).expect(401);
    await request(server).get(`/api/v1/payments/0`).set(auth(customerToken)).expect(422);
    await request(server).get('/api/v1/payments/2147483647').set(auth(customerToken)).expect(404);

    const ownedOrderPayment = await request(server).get(`/api/v1/payments/${orderPayment.id}`)
      .set(auth(customerToken)).expect(200);
    expect(ownedOrderPayment.body).toMatchObject({
      id: String(orderPayment.id),
      order_id: String(order.id),
      subscription_id: null,
      payment_method_id: String(electronicMethod.id),
      gateway_reference: `status-order-${suffix}`,
      amount: 25,
      status: 'failed',
      failure_reason: 'test failure',
    });
    expect(typeof ownedOrderPayment.body.id).toBe('string');
    expect(typeof ownedOrderPayment.body.order_id).toBe('string');
    expect(ownedOrderPayment.body.subscription_id).toBeNull();
    const ownedSubscriptionPayment = await request(server).get(`/api/v1/payments/${subscriptionPayment.id}`)
      .set(auth(customerToken)).expect(200);
    expect(ownedSubscriptionPayment.body).toMatchObject({
      id: String(subscriptionPayment.id),
      order_id: null,
      subscription_id: String(subscriptionId),
      payment_method_id: String(electronicMethod.id),
      gateway_reference: `status-subscription-${suffix}`,
      amount: 14.6,
      status: 'pending',
      failure_reason: null,
    });
    expect(typeof ownedSubscriptionPayment.body.id).toBe('string');
    expect(ownedSubscriptionPayment.body.order_id).toBeNull();
    expect(typeof ownedSubscriptionPayment.body.subscription_id).toBe('string');
    for (const body of [ownedOrderPayment.body, ownedSubscriptionPayment.body]) {
      expect(body).not.toHaveProperty('customer_id');
      expect(body).not.toHaveProperty('customer');
      expect(body).not.toHaveProperty('order');
      expect(body).not.toHaveProperty('subscription');
      expect(body).not.toHaveProperty('password_hash');
      expect(body).not.toHaveProperty('gateway_payload');
      expect(body).not.toHaveProperty('signature');
    }
    await request(server).get(`/api/v1/payments/${orderPayment.id}`).set(auth(otherCustomerToken)).expect(404);
    await request(server).get(`/api/v1/payments/${subscriptionPayment.id}`).set(auth(otherCustomerToken)).expect(404);
  });

  it('creates owned cancellation requests without directly cancelling, enforcing eligibility, auth, validation, and concurrency', async () => {
    const server = app.getHttpServer();
    const activeWithReason = await createSubscription();
    const withReasonId = Number(activeWithReason.body.id);
    await db.getRepository(Subscription).update({ id: withReasonId }, { status: 'active' });

    await request(server).post(`/api/v1/subscriptions/${withReasonId}/cancellation-requests`).send({}).expect(401);
    await request(server).post(`/api/v1/subscriptions/${withReasonId}/cancellation-requests`)
      .set(auth(adminToken)).send({}).expect(403);
    await request(server).post(`/api/v1/subscriptions/${withReasonId}/cancellation-requests`)
      .set(auth(otherCustomerToken)).send({}).expect(404);
    await request(server).post('/api/v1/subscriptions/2147483647/cancellation-requests')
      .set(auth(customerToken)).send({}).expect(404);
    await request(server).post('/api/v1/subscriptions/0/cancellation-requests')
      .set(auth(customerToken)).send({}).expect(422);

    const accepted = await request(server).post(`/api/v1/subscriptions/${withReasonId}/cancellation-requests`)
      .set(auth(customerToken)).send({ reason: 'Please pause my subscription.' }).expect(201);
    expect(accepted.body).toMatchObject({
      subscription_id: String(withReasonId), reason: 'Please pause my subscription.', status: 'pending',
      reviewed_by: null, reviewed_at: null,
    });
    expect(typeof accepted.body.id).toBe('string');
    expect(accepted.body.id).toEqual(expect.any(String));
    expect(typeof accepted.body.subscription_id).toBe('string');
    expect(accepted.body.reviewed_by).toBeNull();
    expect(await db.getRepository(Subscription).findOneByOrFail({ id: withReasonId })).toMatchObject({ status: 'active' });
    await request(server).post(`/api/v1/subscriptions/${withReasonId}/cancellation-requests`)
      .set(auth(customerToken)).send({}).expect(409);

    const activeWithoutReason = await createSubscription();
    const withoutReasonId = Number(activeWithoutReason.body.id);
    await db.getRepository(Subscription).update({ id: withoutReasonId }, { status: 'active' });
    const acceptedWithoutReason = await request(server).post(`/api/v1/subscriptions/${withoutReasonId}/cancellation-requests`)
      .set(auth(customerToken)).send({}).expect(201);
    expect(acceptedWithoutReason.body).toMatchObject({
      subscription_id: String(withoutReasonId), reason: null, status: 'pending', reviewed_by: null,
    });
    expect(typeof acceptedWithoutReason.body.id).toBe('string');
    expect(typeof acceptedWithoutReason.body.subscription_id).toBe('string');
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: withoutReasonId })).status).toBe('active');

    const pendingPayment = await createSubscription();
    const pendingId = Number(pendingPayment.body.id);
    await request(server).post(`/api/v1/subscriptions/${pendingId}/cancellation-requests`)
      .set(auth(customerToken)).send({}).expect(409);
    expect(await db.getRepository(SubscriptionCancellationRequest).countBy({ subscription_id: pendingId })).toBe(0);

    const concurrent = await createSubscription();
    const concurrentId = Number(concurrent.body.id);
    await db.getRepository(Subscription).update({ id: concurrentId }, { status: 'active' });
    const concurrentResults = await Promise.all([
      request(server).post(`/api/v1/subscriptions/${concurrentId}/cancellation-requests`).set(auth(customerToken)).send({ reason: 'first' }),
      request(server).post(`/api/v1/subscriptions/${concurrentId}/cancellation-requests`).set(auth(customerToken)).send({ reason: 'second' }),
    ]);
    expect(concurrentResults.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(await db.getRepository(SubscriptionCancellationRequest).countBy({ subscription_id: concurrentId, status: 'pending' })).toBe(1);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: concurrentId })).status).toBe('active');

    await request(server).post(`/api/v1/subscriptions/${withReasonId}/cancellation-requests`)
      .set(auth(customerToken)).send({ reason: 'r'.repeat(1001) }).expect(422);
    await request(server).post(`/api/v1/subscriptions/${withoutReasonId}/cancellation-requests`)
      .set(auth(customerToken)).send({ unknown: true }).expect(422);
    expect(await db.getRepository(SubscriptionCancellationRequest).countBy({ subscription_id: withReasonId })).toBe(1);
    expect(await db.getRepository(SubscriptionCancellationRequest).countBy({ subscription_id: withoutReasonId })).toBe(1);
  });

  it('lists and returns only owned subscriptions with filters, pagination, address history, delivery detail, and safe projections', async () => {
    const server = app.getHttpServer();
    const ownActive = await createSubscription();
    const ownActiveId = Number(ownActive.body.id);
    expect(typeof ownActive.body.id).toBe('string');
    expect(ownActive.body.id).toBe(String(ownActiveId));
    expect(typeof ownActive.body.customer_id).toBe('string');
    expect(ownActive.body.customer_id).toBe(String(customer.id));
    expect(ownActive.body.address).toMatchObject({
      id: String(address.id),
      delivery_zone_id: String(address.delivery_zone_id),
    });
    expect(typeof ownActive.body.address.id).toBe('string');
    expect(typeof ownActive.body.address.delivery_zone_id).toBe('string');
    expect(ownActive.body.address).not.toHaveProperty('delivery_zone');
    await db.getRepository(Subscription).update({ id: ownActiveId }, { status: 'active' });
    const deliveryRepo = db.getRepository(SubscriptionDelivery);
    await deliveryRepo.save([
      { subscription_id: ownActiveId, delivery_date: '2028-04-01', status: 'delivered' },
      { subscription_id: ownActiveId, delivery_date: '2028-04-08', status: 'scheduled' },
      { subscription_id: ownActiveId, delivery_date: '2028-04-15', status: 'cancelled' },
    ]);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: ownActiveId, payment_method_id: electronicMethod.id,
      gateway_reference: `history-payment-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    await db.getRepository(Refund).save({
      order_id: null, subscription_id: ownActiveId, amount: '2.50', reason: 'history test',
      recorded_by: admin.id, recorded_at: new Date(),
    });
    await db.getRepository(SubscriptionCancellationRequest).save({
      subscription_id: ownActiveId, requested_at: new Date(), reason: 'reviewed history', status: 'rejected',
      reviewed_by: admin.id, reviewed_at: new Date(),
    });
    const otherOwned = await request(server).post('/api/v1/subscriptions').set(auth(otherCustomerToken))
      .send({ ...createBody(), address_id: foreignAddress.id }).expect(201);
    const otherOwnedId = Number(otherOwned.body.id);
    expect(typeof otherOwned.body.id).toBe('string');

    await request(server).get('/api/v1/subscriptions').expect(401);
    await request(server).get('/api/v1/subscriptions').set(auth(adminToken)).expect(403);
    const activePage = await request(server).get('/api/v1/subscriptions?status=active&page=1&limit=1')
      .set(auth(customerToken)).expect(200);
    expect(activePage.body.data).toHaveLength(1);
    expect(activePage.body.meta).toMatchObject({ page: 1, limit: 1 });
    const allActive = await request(server).get('/api/v1/subscriptions?status=active&limit=100')
      .set(auth(customerToken)).expect(200);
    expect(allActive.body.data.map(({ id }: { id: string }) => id)).toContain(String(ownActiveId));
    expect(allActive.body.data.map(({ id }: { id: string }) => id)).not.toContain(String(otherOwnedId));
    const listedOwn = allActive.body.data.find((row: { id: string }) => row.id === String(ownActiveId));
    expect(listedOwn.address).toMatchObject({
      id: String(address.id),
      delivery_zone_id: String(address.delivery_zone_id),
    });
    expect(listedOwn.address).not.toHaveProperty('delivery_zone');
    expect(typeof listedOwn.id).toBe('string');
    expect(listedOwn.id).toBe(String(ownActiveId));
    expect(typeof listedOwn.customer_id).toBe('string');
    const pending = await request(server).get('/api/v1/subscriptions?status=pending_payment&limit=100')
      .set(auth(customerToken)).expect(200);
    expect(pending.body.data.map(({ id }: { id: string }) => id)).not.toContain(String(ownActiveId));
    expect(pending.body.data.map(({ id }: { id: string }) => id)).not.toContain(String(otherOwnedId));
    await request(server).get('/api/v1/subscriptions?status=not-a-status').set(auth(customerToken)).expect(422);
    const hugePage = await request(server).get('/api/v1/subscriptions?page=999999999999999999999')
      .set(auth(customerToken)).expect(200);
    expect(hugePage.body.data).toEqual([]);

    const addressRepository = db.getRepository(Address);
    const originalAddress = await addressRepository.findOneByOrFail({ id: address.id });
    await addressRepository.update({ id: address.id }, { deleted_at: new Date() });
    try {
      const detail = await request(server).get(`/api/v1/subscriptions/${ownActiveId}`)
        .set(auth(customerToken)).expect(200);
      expect(detail.body).toMatchObject({
        id: String(ownActiveId), customer_id: String(customer.id), status: 'active',
        deliveries_done: 1, deliveries_remaining: 1,
      });
      expect(typeof detail.body.id).toBe('string');
      expect(typeof detail.body.customer_id).toBe('string');
      expect(detail.body.address).toMatchObject({
        id: String(address.id),
        delivery_zone_id: String(address.delivery_zone_id),
        city: originalAddress.city,
        street: originalAddress.street,
      });
      expect(typeof detail.body.address.id).toBe('string');
      expect(typeof detail.body.address.delivery_zone_id).toBe('string');
      expect(detail.body.address).not.toHaveProperty('delivery_zone');
      expect(detail.body.address.deleted_at).toBeTruthy();
      expect(detail.body.deliveries).toHaveLength(3);
      expect(detail.body.deliveries.map(({ status }: { status: string }) => status)).toEqual(['delivered', 'scheduled', 'cancelled']);
      for (const delivery of detail.body.deliveries) {
        expect(typeof delivery.id).toBe('string');
        expect(typeof delivery.subscription_id).toBe('string');
        expect(delivery.subscription_id).toBe(String(ownActiveId));
      }
      expect(detail.body.cancellation_requests).toHaveLength(1);
      expect(detail.body.cancellation_requests[0]).toMatchObject({
        id: expect.any(String),
        subscription_id: String(ownActiveId),
        reason: 'reviewed history',
        status: 'rejected',
        reviewed_by: String(admin.id),
      });
      expect(typeof detail.body.cancellation_requests[0].id).toBe('string');
      expect(typeof detail.body.cancellation_requests[0].subscription_id).toBe('string');
      expect(typeof detail.body.cancellation_requests[0].reviewed_by).toBe('string');
      expect(detail.body.payment_transactions).toHaveLength(1);
      expect(detail.body.payment_transactions[0]).toMatchObject({
        id: expect.any(String),
        order_id: null,
        subscription_id: String(ownActiveId),
        payment_method_id: String(electronicMethod.id),
        amount: 14.6,
        status: 'succeeded',
      });
      expect(typeof detail.body.payment_transactions[0].id).toBe('string');
      expect(detail.body.payment_transactions[0].order_id).toBeNull();
      expect(detail.body.payment_transactions[0]).not.toHaveProperty('customer_id');
      expect(detail.body.payment_transactions[0]).not.toHaveProperty('signature');
      expect(detail.body.refunds).toHaveLength(1);
      expect(detail.body.refunds[0]).toMatchObject({
        id: expect.any(String),
        order_id: null,
        subscription_id: String(ownActiveId),
        amount: 2.5,
        reason: 'history test',
        recorded_by: String(admin.id),
      });
      expect(typeof detail.body.refunds[0].id).toBe('string');
      expect(detail.body.refunds[0].order_id).toBeNull();
      expect(detail.body.refunds[0]).not.toHaveProperty('customer_id');
      expect(detail.body.plan).not.toHaveProperty('allows_shipping');
      for (const body of [detail.body, detail.body.address, detail.body.plan, ...detail.body.deliveries, ...detail.body.cancellation_requests, ...detail.body.payment_transactions, ...detail.body.refunds]) {
        expect(body).not.toHaveProperty('password_hash');
        expect(body).not.toHaveProperty('refresh_token_hash');
        expect(body).not.toHaveProperty('otp_hash');
      }
      await request(server).get(`/api/v1/subscriptions/${ownActiveId}`).set(auth(otherCustomerToken)).expect(404);
      await request(server).get('/api/v1/subscriptions/2147483647').set(auth(customerToken)).expect(404);
      await request(server).get('/api/v1/subscriptions/0').set(auth(customerToken)).expect(422);
    } finally {
      await addressRepository.update({ id: address.id }, { deleted_at: originalAddress.deleted_at });
    }
  });

  it('lists and updates subscription deliveries with permissions, transitions, completion, concurrency, and audit rollback', async () => {
    const server = app.getHttpServer();
    const byDate = await createSubscription();
    const byDateId = Number(byDate.body.id);
    await db.getRepository(Subscription).update({ id: byDateId }, { status: 'active' });
    const deliveryRepo = db.getRepository(SubscriptionDelivery);
    const orderedDeliveries = await deliveryRepo.save([
      { subscription_id: byDateId, delivery_date: '2028-07-14', status: 'scheduled' },
      { subscription_id: byDateId, delivery_date: '2028-07-01', status: 'scheduled' },
      { subscription_id: byDateId, delivery_date: '2028-07-08', status: 'scheduled' },
    ]);

    await request(server).get('/api/v1/admin/subscription-deliveries').expect(401);
    await request(server).get('/api/v1/admin/subscription-deliveries').set(auth(customerToken)).expect(403);
    await request(server).get('/api/v1/admin/subscription-deliveries').set(auth(adminToken)).expect(403);
    await request(server).patch(`/api/v1/admin/subscription-deliveries/${orderedDeliveries[0].id}`)
      .set(auth(customerToken)).send({ status: 'preparing' }).expect(403);
    await grant('subscriptions.view_deliveries');
    await grant('subscriptions.update_delivery_status');

    const listed = await request(server).get('/api/v1/admin/subscription-deliveries')
      .set(auth(adminToken)).query({ subscription_id: byDateId, date_from: '2028-07-01', date_to: '2028-07-14', page: 1, limit: 2 }).expect(200);
    expect(listed.body.data.map(({ delivery_date }: { delivery_date: string }) => delivery_date)).toEqual(['2028-07-01', '2028-07-08']);
    expect(listed.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, total_pages: 2 });
    const listedFirst = listed.body.data[0] as { id: unknown; subscription_id: unknown };
    expect(typeof listedFirst.id).toBe('string');
    expect(typeof listedFirst.subscription_id).toBe('string');
    expect(listedFirst.id).toBe(String(orderedDeliveries[1].id));
    expect(listedFirst.subscription_id).toBe(String(byDateId));
    expect(listed.body.data.every((row: { id: unknown; subscription_id: unknown }) =>
      typeof row.id === 'string' && typeof row.subscription_id === 'string')).toBe(true);
    await request(server).get('/api/v1/admin/subscription-deliveries').set(auth(adminToken))
      .query({ status: 'invalid' }).expect(422);
    await request(server).get('/api/v1/admin/subscription-deliveries').set(auth(adminToken))
      .query({ date_from: '2028-07-15', date_to: '2028-07-01' }).expect(200)
      .expect(({ body }) => expect(body.data).toEqual([]));

    await request(server).patch(`/api/v1/admin/subscription-deliveries/${orderedDeliveries[1].id}`)
      .set(auth(adminToken)).send({ status: 'delivered' }).expect(409);
    await request(server).patch(`/api/v1/admin/subscription-deliveries/${orderedDeliveries[0].id}`)
      .set(auth(adminToken)).send({ status: 'scheduled' }).expect(422);
    await request(server).patch('/api/v1/admin/subscription-deliveries/2147483647')
      .set(auth(adminToken)).send({ status: 'preparing' }).expect(404);
    await request(server).patch('/api/v1/admin/subscription-deliveries/0')
      .set(auth(adminToken)).send({ status: 'preparing' }).expect(422);
    const preparing = await request(server).patch(`/api/v1/admin/subscription-deliveries/${orderedDeliveries[1].id}`)
      .set(auth(adminToken)).send({ status: 'preparing' }).expect(200);
    expect(preparing.body.status).toBe('preparing');
    expect(typeof preparing.body.id).toBe('string');
    expect(typeof preparing.body.subscription_id).toBe('string');
    expect(preparing.body.id).toBe(String(orderedDeliveries[1].id));
    expect(preparing.body.subscription_id).toBe(String(byDateId));
    await request(server).patch(`/api/v1/admin/subscription-deliveries/${orderedDeliveries[1].id}`)
      .set(auth(adminToken)).send({ status: 'delivered' }).expect(200);
    await request(server).patch(`/api/v1/admin/subscription-deliveries/${orderedDeliveries[1].id}`)
      .set(auth(adminToken)).send({ status: 'cancelled' }).expect(409);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: byDateId })).status).toBe('active');

    const allDelivered = await createSubscription();
    const allDeliveredId = Number(allDelivered.body.id);
    await db.getRepository(Subscription).update({ id: allDeliveredId }, { status: 'active' });
    const oneDelivered = await deliveryRepo.save({ subscription_id: allDeliveredId, delivery_date: '2028-08-01', status: 'preparing' });
    await request(server).patch(`/api/v1/admin/subscription-deliveries/${oneDelivered.id}`)
      .set(auth(adminToken)).send({ status: 'delivered' }).expect(200);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: allDeliveredId })).status).toBe('completed');

    const mixed = await createSubscription();
    const mixedId = Number(mixed.body.id);
    await db.getRepository(Subscription).update({ id: mixedId }, { status: 'active' });
    const mixedRows = await deliveryRepo.save([
      { subscription_id: mixedId, delivery_date: '2028-09-01', status: 'delivered' },
      { subscription_id: mixedId, delivery_date: '2028-09-08', status: 'scheduled' },
      { subscription_id: mixedId, delivery_date: '2028-09-15', status: 'cancelled' },
    ]);
    await request(server).patch(`/api/v1/admin/subscription-deliveries/${mixedRows[1].id}`)
      .set(auth(adminToken)).send({ status: 'cancelled' }).expect(200);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: mixedId })).status).toBe('completed');

    const allCancelled = await createSubscription();
    const allCancelledId = Number(allCancelled.body.id);
    await db.getRepository(Subscription).update({ id: allCancelledId }, { status: 'active' });
    const cancelledRows = await deliveryRepo.save([
      { subscription_id: allCancelledId, delivery_date: '2028-10-01', status: 'scheduled' },
      { subscription_id: allCancelledId, delivery_date: '2028-10-08', status: 'scheduled' },
    ]);
    for (const delivery of cancelledRows) {
      await request(server).patch(`/api/v1/admin/subscription-deliveries/${delivery.id}`)
        .set(auth(adminToken)).send({ status: 'cancelled' }).expect(200);
    }
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: allCancelledId })).status).toBe('active');

    const concurrent = await createSubscription();
    const concurrentId = Number(concurrent.body.id);
    await db.getRepository(Subscription).update({ id: concurrentId }, { status: 'active' });
    const concurrentRow = await deliveryRepo.save({ subscription_id: concurrentId, delivery_date: '2028-11-01', status: 'scheduled' });
    const race = await Promise.all([
      request(server).patch(`/api/v1/admin/subscription-deliveries/${concurrentRow.id}`).set(auth(adminToken)).send({ status: 'preparing' }),
      request(server).patch(`/api/v1/admin/subscription-deliveries/${concurrentRow.id}`).set(auth(adminToken)).send({ status: 'preparing' }),
    ]);
    expect(race.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect((await deliveryRepo.findOneByOrFail({ id: concurrentRow.id })).status).toMatch(/^(preparing|cancelled)$/);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: concurrentId })).status).toBe('active');

    const rollback = await createSubscription();
    const rollbackId = Number(rollback.body.id);
    await db.getRepository(Subscription).update({ id: rollbackId }, { status: 'active' });
    const rollbackRow = await deliveryRepo.save({ subscription_id: rollbackId, delivery_date: '2028-12-01', status: 'scheduled' });
    const triggerSuffix = suffix.replaceAll('-', '');
    const triggerName = `fail_delivery_audit_${triggerSuffix}`;
    const functionName = `fail_delivery_audit_fn_${triggerSuffix}`;
    await db.query(`CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_type = 'subscription_delivery' THEN RAISE EXCEPTION 'test delivery audit failure'; END IF; RETURN NEW; END; $$`);
    await db.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "activity_logs" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
    try {
      await request(server).patch(`/api/v1/admin/subscription-deliveries/${rollbackRow.id}`)
        .set(auth(adminToken)).send({ status: 'preparing' }).expect(500);
      expect((await deliveryRepo.findOneByOrFail({ id: rollbackRow.id })).status).toBe('scheduled');
      expect((await db.getRepository(Subscription).findOneByOrFail({ id: rollbackId })).status).toBe('active');
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON "activity_logs"`);
      await db.query(`DROP FUNCTION IF EXISTS "${functionName}"()`);
    }
  });

  it('reviews cancellation requests and records bounded subscription refunds atomically behind permissions', async () => {
    const server = app.getHttpServer();
    await db.getRepository(UserPermission).delete({ user_id: admin.id });
    await request(server).get('/api/v1/admin/subscription-cancellation-requests').expect(401);
    await request(server).get('/api/v1/admin/subscription-cancellation-requests').set(auth(customerToken)).expect(403);
    await request(server).get('/api/v1/admin/subscription-cancellation-requests').set(auth(adminToken)).expect(403);
    await grant('subscriptions.view');
    await grant('subscriptions.update_delivery_status');

    const approvedSubscription = await createSubscription();
    const approvedId = Number(approvedSubscription.body.id);
    await db.getRepository(Subscription).update({ id: approvedId }, { status: 'active' });
    const requestResponse = await request(server).post(`/api/v1/subscriptions/${approvedId}/cancellation-requests`)
      .set(auth(customerToken)).send({ reason: 'Please cancel.' }).expect(201);
    const cancellationId = Number(requestResponse.body.id);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: approvedId, payment_method_id: electronicMethod.id,
      gateway_reference: `review-cancel-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    const deliveryRepo = db.getRepository(SubscriptionDelivery);
    await deliveryRepo.save([
      { subscription_id: approvedId, delivery_date: '2028-05-01', status: 'scheduled' },
      { subscription_id: approvedId, delivery_date: '2028-05-08', status: 'preparing' },
      { subscription_id: approvedId, delivery_date: '2028-05-15', status: 'delivered' },
    ]);

    const pendingList = await request(server).get('/api/v1/admin/subscription-cancellation-requests')
      .set(auth(adminToken)).query({ status: 'pending', page: 1, limit: 10 }).expect(200);
    expect(pendingList.body.data).toEqual(expect.arrayContaining([expect.objectContaining({
      id: String(cancellationId),
      subscription_id: String(approvedId),
      status: 'pending',
      reviewed_by: null,
    })]));
    const pendingRow = pendingList.body.data.find((row: { id: string }) => row.id === String(cancellationId));
    expect(typeof pendingRow.id).toBe('string');
    expect(typeof pendingRow.subscription_id).toBe('string');
    expect(pendingRow.reviewed_by).toBeNull();
    await request(server).get('/api/v1/admin/subscription-cancellation-requests').set(auth(adminToken))
      .query({ status: 'invalid' }).expect(422);

    await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${cancellationId}/approve`)
      .set(auth(adminToken)).send({ amount: -1, reason: 'Refund' }).expect(422);
    await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${cancellationId}/approve`)
      .set(auth(adminToken)).send({ amount: 1, reason: '' }).expect(422);
    await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${cancellationId}/approve`)
      .set(auth(adminToken)).send({ amount: 1, reason: '   ' }).expect(422);
    await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${cancellationId}/approve`)
      .set(auth(adminToken)).send({ amount: 1, reason: 'r'.repeat(1001) }).expect(422);
    await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${cancellationId}/approve`)
      .set(auth(adminToken)).send({ amount: 14.61, reason: 'Refund' }).expect(409);
    const approved = await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${cancellationId}/approve`)
      .set(auth(adminToken)).send({ amount: 2.5, reason: 'Customer request' }).expect(200);
    expect(approved.body).toMatchObject({
      id: String(cancellationId),
      subscription_id: String(approvedId),
      status: 'approved',
      reviewed_by: String(admin.id),
    });
    expect(typeof approved.body.id).toBe('string');
    expect(typeof approved.body.subscription_id).toBe('string');
    expect(typeof approved.body.reviewed_by).toBe('string');
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: approvedId })).status).toBe('cancelled');
    expect((await deliveryRepo.findBy({ subscription_id: approvedId })).sort((a, b) => a.delivery_date.localeCompare(b.delivery_date)).map(({ status }) => status))
      .toEqual(['cancelled', 'preparing', 'delivered']);
    expect(await db.getRepository(Refund).findBy({ subscription_id: approvedId }))
      .toEqual([expect.objectContaining({ amount: '2.50', reason: 'Customer request', recorded_by: admin.id })]);
    await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${cancellationId}/reject`)
      .set(auth(adminToken)).expect(409);

    const rejectedSubscription = await createSubscription();
    const rejectedId = Number(rejectedSubscription.body.id);
    await db.getRepository(Subscription).update({ id: rejectedId }, { status: 'active' });
    const pendingRejected = await request(server).post(`/api/v1/subscriptions/${rejectedId}/cancellation-requests`)
      .set(auth(customerToken)).send({}).expect(201);
    const pendingRejectedId = Number(pendingRejected.body.id);
    const rejected = await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${pendingRejectedId}/reject`)
      .set(auth(adminToken)).expect(200);
    expect(rejected.body).toMatchObject({
      id: String(pendingRejectedId),
      subscription_id: String(rejectedId),
      status: 'rejected',
      reviewed_by: String(admin.id),
    });
    expect(typeof rejected.body.id).toBe('string');
    expect(typeof rejected.body.subscription_id).toBe('string');
    expect(typeof rejected.body.reviewed_by).toBe('string');
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: rejectedId })).status).toBe('active');
    expect((await db.getRepository(SubscriptionCancellationRequest).findOneByOrFail({ id: pendingRejectedId })).status).toBe('rejected');

    const concurrentSubscription = await createSubscription();
    const concurrentId = Number(concurrentSubscription.body.id);
    await db.getRepository(Subscription).update({ id: concurrentId }, { status: 'active' });
    const concurrentRequest = await request(server).post(`/api/v1/subscriptions/${concurrentId}/cancellation-requests`)
      .set(auth(customerToken)).send({ reason: 'race' }).expect(201);
    const concurrentRequestId = Number(concurrentRequest.body.id);
    const reviewRace = await Promise.all([
      request(server).post(`/api/v1/admin/subscription-cancellation-requests/${concurrentRequestId}/reject`).set(auth(adminToken)),
      request(server).post(`/api/v1/admin/subscription-cancellation-requests/${concurrentRequestId}/reject`).set(auth(adminToken)),
    ]);
    expect(reviewRace.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await db.getRepository(SubscriptionCancellationRequest).countBy({ id: concurrentRequestId })).toBe(1);

    const refundSubscription = await createSubscription();
    const refundId = Number(refundSubscription.body.id);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: refundId, payment_method_id: electronicMethod.id,
      gateway_reference: `manual-refund-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    await request(server).post(`/api/v1/admin/subscriptions/${refundId}/refunds`).set(auth(customerToken))
      .send({ amount: 1, reason: 'not an admin' }).expect(403);
    await request(server).post(`/api/v1/admin/subscriptions/${refundId}/refunds`).set(auth(adminToken))
      .send({ amount: 0, reason: 'bad amount' }).expect(422);
    const partialRefund = await request(server).post(`/api/v1/admin/subscriptions/${refundId}/refunds`).set(auth(adminToken))
      .send({ amount: 10, reason: 'partial' }).expect(201);
    expect(partialRefund.body).toMatchObject({
      id: expect.any(String),
      order_id: null,
      subscription_id: String(refundId),
      amount: 10,
      reason: 'partial',
      recorded_by: String(admin.id),
    });
    expect(typeof partialRefund.body.id).toBe('string');
    expect(partialRefund.body.order_id).toBeNull();
    expect(typeof partialRefund.body.subscription_id).toBe('string');
    expect(typeof partialRefund.body.recorded_by).toBe('string');
    await request(server).post(`/api/v1/admin/subscriptions/${refundId}/refunds`).set(auth(adminToken))
      .send({ amount: 4.61, reason: 'too much after prior refund' }).expect(409);
    await request(server).post(`/api/v1/admin/subscriptions/${refundId}/refunds`).set(auth(adminToken))
      .send({ amount: 4.6, reason: 'remaining' }).expect(201);
    await request(server).post(`/api/v1/admin/subscriptions/${refundId}/refunds`).set(auth(adminToken))
      .send({ amount: 0.01, reason: 'over captured total' }).expect(409);

    const refundRace = await createSubscription();
    const refundRaceId = Number(refundRace.body.id);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: refundRaceId, payment_method_id: electronicMethod.id,
      gateway_reference: `refund-race-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    const simultaneousRefunds = await Promise.all([
      request(server).post(`/api/v1/admin/subscriptions/${refundRaceId}/refunds`).set(auth(adminToken)).send({ amount: 8, reason: 'first' }),
      request(server).post(`/api/v1/admin/subscriptions/${refundRaceId}/refunds`).set(auth(adminToken)).send({ amount: 8, reason: 'second' }),
    ]);
    expect(simultaneousRefunds.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(await db.getRepository(Refund).countBy({ subscription_id: refundRaceId })).toBe(1);

    const rollbackSubscription = await createSubscription();
    const rollbackId = Number(rollbackSubscription.body.id);
    await db.getRepository(Subscription).update({ id: rollbackId }, { status: 'active' });
    const rollbackRequest = await request(server).post(`/api/v1/subscriptions/${rollbackId}/cancellation-requests`)
      .set(auth(customerToken)).send({ reason: 'rollback' }).expect(201);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: rollbackId, payment_method_id: electronicMethod.id,
      gateway_reference: `rollback-refund-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    const rollbackDelivery = await deliveryRepo.save({ subscription_id: rollbackId, delivery_date: '2028-06-01', status: 'scheduled' });
    const triggerSuffix = suffix.replaceAll('-', '');
    const triggerName = `fail_cancel_audit_${triggerSuffix}`;
    const functionName = `fail_cancel_audit_fn_${triggerSuffix}`;
    await db.query(`CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_type = 'refund' THEN RAISE EXCEPTION 'test cancellation audit failure'; END IF; RETURN NEW; END; $$`);
    await db.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "activity_logs" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
    const rollbackRequestId = Number(rollbackRequest.body.id);
    try {
      await request(server).post(`/api/v1/admin/subscription-cancellation-requests/${rollbackRequestId}/approve`)
        .set(auth(adminToken)).send({ amount: 2, reason: 'rollback' }).expect(500);
      expect((await db.getRepository(SubscriptionCancellationRequest).findOneByOrFail({ id: rollbackRequestId })).status).toBe('pending');
      expect((await db.getRepository(Subscription).findOneByOrFail({ id: rollbackId })).status).toBe('active');
      expect(await db.getRepository(Refund).countBy({ subscription_id: rollbackId })).toBe(0);
      expect((await deliveryRepo.findOneByOrFail({ id: rollbackDelivery.id })).status).toBe('scheduled');
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON "activity_logs"`);
      await db.query(`DROP FUNCTION IF EXISTS "${functionName}"()`);
    }
  });

  it('lists and returns admin subscriptions across customers with filters and complete operational history', async () => {
    const server = app.getHttpServer();
    await db.getRepository(UserPermission).delete({ user_id: admin.id });
    await request(server).get('/api/v1/admin/subscriptions').expect(401);
    await request(server).get('/api/v1/admin/subscriptions').set(auth(customerToken)).expect(403);
    await request(server).get('/api/v1/admin/subscriptions').set(auth(adminToken)).expect(403);
    await request(server).get('/api/v1/admin/subscriptions/2147483647').set(auth(adminToken)).expect(403);
    await grant('subscriptions.view');

    const own = await createSubscription();
    const ownId = Number(own.body.id);
    await db.getRepository(Subscription).update({ id: ownId }, { status: 'active' });
    const otherOwn = await request(server).post('/api/v1/subscriptions').set(auth(otherCustomerToken))
      .send({ ...createBody(), address_id: foreignAddress.id }).expect(201);
    const otherId = Number(otherOwn.body.id);
    const currentSubscription = await db.getRepository(Subscription).findOneByOrFail({ id: ownId });
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: ownId, payment_method_id: electronicMethod.id,
      gateway_reference: `admin-detail-payment-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    await db.getRepository(Refund).save({
      order_id: null, subscription_id: ownId, amount: '1.25', reason: 'admin detail refund',
      recorded_by: admin.id, recorded_at: new Date(),
    });
    await db.getRepository(SubscriptionCancellationRequest).save({
      subscription_id: ownId, requested_at: new Date(), reason: 'admin detail request', status: 'pending',
      reviewed_by: null, reviewed_at: null,
    });
    await db.getRepository(SubscriptionDelivery).save([
      { subscription_id: ownId, delivery_date: '2028-03-01', status: 'delivered' },
      { subscription_id: ownId, delivery_date: '2028-03-08', status: 'scheduled' },
    ]);

    const list = await request(server).get('/api/v1/admin/subscriptions')
      .set(auth(adminToken)).query({ customer_id: customer.id, plan_id: plan.id, grandma_id: grandma.id, limit: 100 }).expect(200);
    expect(list.body.data.map(({ id }: { id: string }) => id)).toContain(String(ownId));
    expect(list.body.data.map(({ id }: { id: string }) => id)).not.toContain(String(otherId));
    expect(list.body.data.find(({ id }: { id: string }) => id === String(ownId)).plan.box.category).toHaveProperty('allows_shipping', true);
    expect(list.body.data.find(({ id }: { id: string }) => id === String(ownId))).not.toHaveProperty('deliveries');
    expect(typeof list.body.data.find(({ id }: { id: string }) => id === String(ownId)).id).toBe('string');
    expect(typeof list.body.data.find(({ id }: { id: string }) => id === String(ownId)).customer_id).toBe('string');
    const byStatus = await request(server).get('/api/v1/admin/subscriptions').set(auth(adminToken))
      .query({ customer_id: customer.id, status: 'active', limit: 100 }).expect(200);
    expect(byStatus.body.data.map(({ id }: { id: string }) => id)).toContain(String(ownId));
    expect(byStatus.body.data.map(({ id }: { id: string }) => id)).not.toContain(String(otherId));
    const noMatches = await request(server).get('/api/v1/admin/subscriptions').set(auth(adminToken))
      .query({ plan_id: 2147483647, grandma_id: 2147483647 }).expect(200);
    expect(noMatches.body.data).toEqual([]);
    await request(server).get('/api/v1/admin/subscriptions').set(auth(adminToken)).query({ status: 'bogus' }).expect(422);
    await request(server).get('/api/v1/admin/subscriptions').set(auth(adminToken)).query({ page: 0 }).expect(422);
    const hugePage = await request(server).get('/api/v1/admin/subscriptions').set(auth(adminToken))
      .query({ page: '999999999999999999999' }).expect(200);
    expect(hugePage.body.data).toEqual([]);
    expect(hugePage.body.meta.page).toBeGreaterThan(1);

    const detail = await request(server).get(`/api/v1/admin/subscriptions/${ownId}`).set(auth(adminToken)).expect(200);
    expect(detail.body).toMatchObject({ id: String(ownId), customer_id: String(customer.id), status: 'active' });
    expect(typeof detail.body.id).toBe('string');
    expect(typeof detail.body.customer_id).toBe('string');
    expect(detail.body.address).toMatchObject({
      id: String(address.id),
      delivery_zone_id: String(address.delivery_zone_id),
    });
    expect(typeof detail.body.address.id).toBe('string');
    expect(typeof detail.body.address.delivery_zone_id).toBe('string');
    expect(detail.body.address).not.toHaveProperty('delivery_zone');
    expect(detail.body.plan.box.category).toHaveProperty('allows_shipping', true);
    expect(detail.body.deliveries_done).toBe(1);
    expect(detail.body.deliveries_remaining).toBe(1);
    expect(detail.body.deliveries).toHaveLength(2);
    for (const delivery of detail.body.deliveries) {
      expect(typeof delivery.id).toBe('string');
      expect(typeof delivery.subscription_id).toBe('string');
      expect(delivery.subscription_id).toBe(String(ownId));
    }
    expect(detail.body.cancellation_requests).toEqual([expect.objectContaining({
      id: expect.any(String),
      subscription_id: String(ownId),
      reason: 'admin detail request',
      status: 'pending',
      reviewed_by: null,
    })]);
    expect(typeof detail.body.cancellation_requests[0].id).toBe('string');
    expect(typeof detail.body.cancellation_requests[0].subscription_id).toBe('string');
    expect(detail.body.cancellation_requests[0].reviewed_by).toBeNull();
    expect(detail.body.payment_transactions).toEqual([expect.objectContaining({
      id: expect.any(String),
      order_id: null,
      subscription_id: String(ownId),
      payment_method_id: String(electronicMethod.id),
      amount: 14.6,
      status: 'succeeded',
    })]);
    expect(typeof detail.body.payment_transactions[0].id).toBe('string');
    expect(detail.body.payment_transactions[0].order_id).toBeNull();
    expect(detail.body.refunds).toEqual([expect.objectContaining({
      id: expect.any(String),
      order_id: null,
      subscription_id: String(ownId),
      amount: 1.25,
      reason: 'admin detail refund',
      recorded_by: String(admin.id),
    })]);
    expect(typeof detail.body.refunds[0].id).toBe('string');
    expect(detail.body.refunds[0].order_id).toBeNull();
    expect(typeof detail.body.refunds[0].recorded_by).toBe('string');
    for (const body of [detail.body, detail.body.address, detail.body.plan, detail.body.customer,
      ...detail.body.deliveries, ...detail.body.cancellation_requests, ...detail.body.payment_transactions, ...detail.body.refunds]) {
      if (!body) continue;
      expect(body).not.toHaveProperty('password_hash');
      expect(body).not.toHaveProperty('refresh_token_hash');
      expect(body).not.toHaveProperty('otp_hash');
      expect(body).not.toHaveProperty('gateway_payload');
      expect(body).not.toHaveProperty('signature');
    }
    await request(server).get(`/api/v1/admin/subscriptions/${ownId}`).set(auth(customerToken)).expect(403);
    await request(server).get('/api/v1/admin/subscriptions/0').set(auth(adminToken)).expect(422);
    await request(server).get('/api/v1/admin/subscriptions/2147483647').set(auth(adminToken)).expect(404);
    expect(currentSubscription.customer_id).toBe(customer.id);
  });

  it('activates only on successful payment and creates weekly deliveries once inside the transaction', async () => {
    const created = await createSubscription();
    const id = Number(created.body.id);
    const activation = app.get(SubscriptionActivationService);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: id, payment_method_id: electronicMethod.id,
      gateway_reference: `pending-activation-${suffix}`, amount: '14.60', status: 'pending', failure_reason: null,
    });
    expect(await db.transaction((manager) => activation.activatePaid(manager, id))).toBe(false);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id })).status).toBe('pending_payment');
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: id })).toBe(0);

    await db.getRepository(PaymentTransaction).update({ subscription_id: id }, { status: 'succeeded' });
    expect(await db.transaction((manager) => activation.activatePaid(manager, id))).toBe(true);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id })).status).toBe('active');
    const expectedDates = [0, 7, 14].map((days) => addDays(created.body.start_date as string, days));
    const deliveries = await db.getRepository(SubscriptionDelivery).find({
      where: { subscription_id: id }, order: { delivery_date: 'ASC' },
    });
    expect(deliveries.map(({ delivery_date, status }) => [delivery_date, status]))
      .toEqual(expectedDates.map((date) => [date, 'scheduled']));
    expect(await db.transaction((manager) => activation.activatePaid(manager, id))).toBe(false);
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: id })).toBe(3);
  });

  it('clamps seasonal delivery dates at month ends across calendar quarters', async () => {
    seasonalPlan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id, season_id: null, box_id: product.id, plan_type: 'seasonal',
      name: `sub-create-seasonal-${suffix}`, image_url: null, price: '12.35', duration_days: 360,
      deliveries_count: 4, availability_status: 'active',
    });
    const created = await createSubscription({ plan_id: seasonalPlan.id, start_date: '2028-01-31' });
    const id = Number(created.body.id);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: id, payment_method_id: electronicMethod.id,
      gateway_reference: `seasonal-activation-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });

    expect(await db.transaction((manager) => app.get(SubscriptionActivationService).activatePaid(manager, id))).toBe(true);
    const deliveries = await db.getRepository(SubscriptionDelivery).find({
      where: { subscription_id: id }, order: { delivery_date: 'ASC' },
    });
    expect(deliveries.map(({ delivery_date }) => delivery_date)).toEqual([
      '2028-01-31', '2028-04-30', '2028-07-31', '2028-10-31',
    ]);
  });

  it('cancels successful payments at the exact deadline and never reactivates cancelled rows', async () => {
    const activation = app.get(SubscriptionActivationService);
    const deadlineCase = await createSubscription();
    const deadlineId = Number(deadlineCase.body.id);
    const exactDeadline = new Date(Date.now() - 10);
    await db.getRepository(Subscription).update({ id: deadlineId }, { payment_deadline: exactDeadline });
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: deadlineId, payment_method_id: electronicMethod.id,
      gateway_reference: `deadline-edge-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    expect(await db.transaction((manager) => activation.activatePaid(manager, deadlineId, exactDeadline))).toBe(false);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: deadlineId })).status).toBe('cancelled');
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: deadlineId })).toBe(0);

    const cancelled = await createSubscription();
    const cancelledId = Number(cancelled.body.id);
    await db.getRepository(Subscription).update({ id: cancelledId }, { status: 'cancelled' });
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: cancelledId, payment_method_id: electronicMethod.id,
      gateway_reference: `already-cancelled-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    expect(await db.transaction((manager) => activation.activatePaid(manager, cancelledId))).toBe(false);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: cancelledId })).status).toBe('cancelled');
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: cancelledId })).toBe(0);
  });

  it('rolls back subscription activation if a delivery insert fails', async () => {
    const created = await createSubscription();
    const id = Number(created.body.id);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: id, payment_method_id: electronicMethod.id,
      gateway_reference: `activation-rollback-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    const triggerSuffix = suffix.replaceAll('-', '');
    const triggerName = `fail_activation_delivery_${triggerSuffix}`;
    const functionName = `fail_activation_delivery_fn_${triggerSuffix}`;
    await db.query(`CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test delivery insert failure'; END; $$`);
    await db.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "subscription_deliveries" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
    try {
      await expect(db.transaction((manager) => app.get(SubscriptionActivationService).activatePaid(manager, id)))
        .rejects.toThrow('test delivery insert failure');
      expect((await db.getRepository(Subscription).findOneByOrFail({ id })).status).toBe('pending_payment');
      expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: id })).toBe(0);
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON "subscription_deliveries"`);
      await db.query(`DROP FUNCTION IF EXISTS "${functionName}"()`);
    }
  });

  it('serializes activation against concurrent expiry for a successfully paid subscription', async () => {
    const created = await createSubscription();
    const id = Number(created.body.id);
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: id, payment_method_id: electronicMethod.id,
      gateway_reference: `activation-expiry-race-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    const activation = app.get(SubscriptionActivationService);
    const expiry = app.get(SubscriptionExpiryService);
    const [activated, expired] = await Promise.all([
      db.transaction((manager) => activation.activatePaid(manager, id)),
      expiry.expire(id),
    ]);
    expect(activated).toBe(true);
    expect(expired).toBe(false);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id })).status).toBe('active');
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: id })).toBe(3);
  }, 20000);

  it('uses the post-lock time when a deadline passes while activation or expiry waits', async () => {
    const activation = app.get(SubscriptionActivationService);
    const expiry = app.get(SubscriptionExpiryService);
    const activationCase = await createSubscription();
    const activationId = Number(activationCase.body.id);
    const activationDeadline = new Date(Date.now() + 2_000);
    await db.getRepository(Subscription).update({ id: activationId }, { payment_deadline: activationDeadline });
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: activationId, payment_method_id: electronicMethod.id,
      gateway_reference: `deadline-wait-activation-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    const activationLock = db.createQueryRunner();
    await activationLock.connect();
    await activationLock.startTransaction();
    let activationAttempt: Promise<boolean>;
    let activationFinished = false;
    try {
      await activationLock.manager.getRepository(Subscription).findOneOrFail({
        where: { id: activationId }, lock: { mode: 'pessimistic_write' },
      });
      activationAttempt = db.transaction((manager) => activation.activatePaid(manager, activationId))
        .then((activated) => { activationFinished = true; return activated; });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(activationFinished).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      await activationLock.commitTransaction();
    } finally {
      if (activationLock.isTransactionActive) await activationLock.rollbackTransaction();
      await activationLock.release();
    }
    expect(await activationAttempt!).toBe(false);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: activationId })).status).toBe('cancelled');
    expect(await db.getRepository(SubscriptionDelivery).countBy({ subscription_id: activationId })).toBe(0);

    const expiryCase = await createSubscription();
    const expiryId = Number(expiryCase.body.id);
    const expiryDeadline = new Date(Date.now() + 2_000);
    await db.getRepository(Subscription).update({ id: expiryId }, { payment_deadline: expiryDeadline });
    const expiryLock = db.createQueryRunner();
    await expiryLock.connect();
    await expiryLock.startTransaction();
    let expiryAttempt: Promise<boolean>;
    let expiryFinished = false;
    try {
      await expiryLock.manager.getRepository(Subscription).findOneOrFail({
        where: { id: expiryId }, lock: { mode: 'pessimistic_write' },
      });
      expiryAttempt = expiry.expire(expiryId).then((expired) => { expiryFinished = true; return expired; });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(expiryFinished).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      await expiryLock.commitTransaction();
    } finally {
      if (expiryLock.isTransactionActive) await expiryLock.rollbackTransaction();
      await expiryLock.release();
    }
    expect(await expiryAttempt!).toBe(true);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: expiryId })).status).toBe('cancelled');
  }, 20000);

  it('expires at the deadline, preserves paid rows, and serializes concurrent expiry attempts', async () => {
    const expiry = app.get(SubscriptionExpiryService);
    const boundary = await createSubscription();
    const boundaryId = Number(boundary.body.id);
    const exactDeadline = boundary.body.payment_deadline as string;
    expect(await expiry.expire(boundaryId, new Date(new Date(exactDeadline).getTime() - 1))).toBe(false);
    expect(await expiry.expire(boundaryId, new Date(exactDeadline))).toBe(true);
    expect(await expiry.expire(boundaryId, new Date(exactDeadline))).toBe(false);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: boundaryId })).status).toBe('cancelled');

    const paid = await createSubscription();
    const paidId = Number(paid.body.id);
    await db.getRepository(Subscription).update({ id: paidId }, { payment_deadline: new Date(Date.now() - 1_000) });
    await db.getRepository(PaymentTransaction).save({
      order_id: null, subscription_id: paidId, payment_method_id: electronicMethod.id,
      gateway_reference: `paid-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
    });
    expect(await expiry.expire(paidId, new Date())).toBe(false);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: paidId })).status).toBe('pending_payment');

    const concurrent = await createSubscription();
    const concurrentId = Number(concurrent.body.id);
    await db.getRepository(Subscription).update({ id: concurrentId }, { payment_deadline: new Date(Date.now() - 1_000) });
    const results = await Promise.all([expiry.expire(concurrentId), expiry.expire(concurrentId)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.filter((result) => !result)).toHaveLength(1);
    expect((await db.getRepository(Subscription).findOneByOrFail({ id: concurrentId })).status).toBe('cancelled');
  }, 30000);

  it('runs an immediate expiry job through the real BullMQ worker', async () => {
    const created = await createSubscription();
    const id = Number(created.body.id);
    const deadline = new Date(Date.now() - 1_000);
    await db.getRepository(Subscription).update({ id }, { payment_deadline: deadline });

    const jobId = `expire-subscription-${id}`;
    const delayedJob = await queue.getJob(jobId);
    expect(delayedJob?.data).toEqual({ subscriptionId: id });
    await delayedJob?.remove();

    await app.get(SubscriptionExpiryQueue).schedule(id, deadline);
    const expiresAt = Date.now() + 10_000;
    let status: string | undefined;
    do {
      status = (await db.getRepository(Subscription).findOneByOrFail({ id })).status;
      if (status === 'cancelled') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    } while (Date.now() < expiresAt);

    expect(status).toBe('cancelled');
  }, 20000);

  it('waits for payment success holding the subscription lock and preserves the active state', async () => {
    const created = await createSubscription();
    const id = Number(created.body.id);
    await db.getRepository(Subscription).update({ id }, { payment_deadline: new Date(Date.now() - 1_000) });

    const paymentWriter = db.createQueryRunner();
    await paymentWriter.connect();
    await paymentWriter.startTransaction();
    let expiryFinished = false;
    try {
      const subscription = await paymentWriter.manager.getRepository(Subscription).findOneOrFail({
        where: { id }, lock: { mode: 'pessimistic_write' },
      });
      await paymentWriter.manager.getRepository(PaymentTransaction).save({
        order_id: null, subscription_id: id, payment_method_id: electronicMethod.id,
        gateway_reference: `racing-paid-${suffix}`, amount: '14.60', status: 'succeeded', failure_reason: null,
      });
      subscription.status = 'active';
      await paymentWriter.manager.getRepository(Subscription).save(subscription);

      const expiry = app.get(SubscriptionExpiryService).expire(id).then((expired) => {
        expiryFinished = true;
        return expired;
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(expiryFinished).toBe(false);

      await paymentWriter.commitTransaction();
      await expect(expiry).resolves.toBe(false);
      expect((await db.getRepository(Subscription).findOneByOrFail({ id })).status).toBe('active');
    } finally {
      if (paymentWriter.isTransactionActive) await paymentWriter.rollbackTransaction();
      await paymentWriter.release();
    }
  }, 20000);
});

