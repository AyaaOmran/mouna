import net from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV ??= 'test';
  process.env.JWT_ACCESS_SECRET ??= '0123456789abcdef0123456789abcdef';
  process.env.REDIS_URL ??= 'redis://localhost:6379';
  process.env.SMS_PROVIDER ??= 'console';
  process.env.PUBLIC_WEB_ORIGIN ??= 'https://monat.example.test';
});

vi.mock('../src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() {
      throw new Error('Auth throttling is outside this suite');
    }
  },
}));

import { createValidationPipe } from '../src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import {
  ConfiguredMediaStorage,
  MediaStorage,
} from '../src/common/storage/media-storage.js';
import { AppModule } from '../src/app.module.js';
import { Category } from '../src/modules/catalog/entities/category.entity.js';
import { Product } from '../src/modules/catalog/entities/product.entity.js';
import { DeliveryPeriod } from '../src/modules/delivery/entities/delivery-period.entity.js';
import { DeliveryZone } from '../src/modules/delivery/entities/delivery-zone.entity.js';
import { ShippingCountry } from '../src/modules/delivery/entities/shipping-country.entity.js';
import { Grandma } from '../src/modules/grandmas/entities/grandma.entity.js';
import { Address } from '../src/modules/identity/entities/address.entity.js';
import { Permission } from '../src/modules/identity/entities/permission.entity.js';
import { UserPermission } from '../src/modules/identity/entities/user-permission.entity.js';
import {
  User,
  UserRole,
  UserStatus,
} from '../src/modules/identity/entities/user.entity.js';
import { PaymentMethod } from '../src/modules/payments/entities/payment-method.entity.js';
import { PaymentTransaction } from '../src/modules/payments/entities/payment-transaction.entity.js';
import { Refund } from '../src/modules/payments/entities/refund.entity.js';
import { OrderEventDetail } from '../src/modules/orders/entities/order-event-detail.entity.js';
import { OrderGiftDetail } from '../src/modules/orders/entities/order-gift-detail.entity.js';
import { OrderItem } from '../src/modules/orders/entities/order-item.entity.js';
import { OrderShippingDetail } from '../src/modules/orders/entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from '../src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../src/modules/orders/entities/order.entity.js';
import { uniqueTestPhone } from './helpers/unique-phone.js';

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Admin order HTTP tests require a configured _test database');
}

function portOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (open: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(400);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function redisAcceptsConnections(): Promise<boolean> {
  const url = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
  const port = Number(url.port || 6379);
  const hosts =
    url.hostname === 'localhost' ? ['127.0.0.1', '::1'] : [url.hostname];
  for (const host of hosts) {
    if (await portOpen(host, port)) return true;
  }
  return false;
}

const describeDatabase =
  configured && (await redisAcceptsConnections()) ? describe : describe.skip;

describeDatabase('Admin order reads with PostgreSQL and real guards', () => {
  let app: INestApplication;
  let db: DataSource;
  let mediaDirectory: string;
  const suffix = randomUUID();
  const passwordHash = `argon2id-admin-orders-${suffix}`;
  let grandma: Grandma;
  let category: Category;
  let product: Product;
  let zone: DeliveryZone;
  let country: ShippingCountry;
  let period: DeliveryPeriod;
  let paymentMethod: PaymentMethod;
  let customerA: User;
  let customerB: User;
  let viewer: User;
  let editor: User;
  let viewerToken: string;
  let editorToken: string;
  let customerAToken: string;
  let customerBToken: string;
  let detail: Order;
  let boundaryEnd: Order;
  let beforeWindow: Order;
  let afterWindow: Order;
  let eventOrder: Order;
  let giftOrder: Order;
  let shippingOrder: Order;
  let tieLow: Order;
  let tieHigh: Order;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    mediaDirectory = await mkdtemp(join(tmpdir(), 'monat-admin-orders-'));
    const mediaStorage = new ConfiguredMediaStorage(
      new ConfigService({
        STORAGE_PROVIDER: 'local',
        LOCAL_MEDIA_DIRECTORY: mediaDirectory,
        MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/',
      }),
    );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MediaStorage)
      .useValue(mediaStorage)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    db = app.get(DataSource);

    const tokenFor = (userId: number) =>
      new JwtService().sign(
        { sub: userId },
        {
          secret: app
            .get(ConfigService)
            .getOrThrow<string>('JWT_ACCESS_SECRET'),
          algorithm: 'HS256',
        },
      );
    const person = {
      first_name: 'اختبار',
      last_name: 'طلبات',
      password_hash: passwordHash,
      status: UserStatus.ACTIVE,
    };
    customerA = await db.getRepository(User).save({
      ...person,
      role: UserRole.CUSTOMER,
      phone: uniqueTestPhone(),
    });
    customerB = await db.getRepository(User).save({
      ...person,
      role: UserRole.CUSTOMER,
      phone: uniqueTestPhone(),
    });
    viewer = await db.getRepository(User).save({
      ...person,
      role: UserRole.ADMIN,
      phone: uniqueTestPhone(),
    });
    editor = await db.getRepository(User).save({
      ...person,
      role: UserRole.ADMIN,
      phone: uniqueTestPhone(),
    });
    viewerToken = tokenFor(viewer.id);
    editorToken = tokenFor(editor.id);
    customerAToken = tokenFor(customerA.id);
    customerBToken = tokenFor(customerB.id);
    await db
      .getRepository(Permission)
      .createQueryBuilder()
      .insert()
      .values({ key: 'orders.view' })
      .orIgnore()
      .execute();
    const permission = await db
      .getRepository(Permission)
      .findOneByOrFail({ key: 'orders.view' });
    await db
      .getRepository(UserPermission)
      .save({ user_id: viewer.id, permission_id: permission.id });

    category = await db.getRepository(Category).save({
      name: `admin-orders-${suffix}`,
      status: 'active',
      allows_shipping: true,
    });
    grandma = await db.getRepository(Grandma).save({
      name: `admin-orders-${suffix}`,
      status: 'active',
      admin_phone: '+963955000001',
      order_hours_from: '08:00:00',
      order_hours_to: '14:00:00',
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `admin-orders-${suffix}`,
      price: '10.00',
      sale_unit: 'كيلو',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '5',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: true,
      channel_event: true,
    });
    zone = await db.getRepository(DeliveryZone).save({
      name: `admin-orders-${suffix}`,
      fee: '5.00',
      isActive: true,
    });
    country = await db.getRepository(ShippingCountry).save({
      name: `admin-orders-${suffix}`,
      fee: '12.00',
      isActive: true,
    });
    period = await db.getRepository(DeliveryPeriod).save({
      name: `admin-orders-${suffix}`,
      startTime: '09:00:00',
      endTime: '12:00:00',
    });
    paymentMethod = await db.getRepository(PaymentMethod).save({
      name: `admin-orders-${suffix}`,
      type: 'cash_on_delivery',
      isActive: true,
    });
    const address = await db.getRepository(Address).save({
      user_id: customerA.id,
      delivery_zone_id: zone.id,
      city: 'دمشق',
      street: 'شارع',
      phone: customerA.phone,
      is_default: true,
    });

    const saveOrder = async (values: Partial<Order>) =>
      db.getRepository(Order).save({
        customer_id: customerA.id,
        grandma_id: grandma.id,
        order_type: 'regular',
        is_scheduled: false,
        is_gift: false,
        status: 'pending',
        payment_status: 'unpaid',
        subtotal: '10.00',
        fee_amount: '5.00',
        total_amount: '15.00',
        inventory_held: false,
        ...values,
      });
    const stamp = async (order: Order, createdAt: string) => {
      await db.query(`UPDATE orders SET created_at = $1 WHERE id = $2`, [
        new Date(createdAt),
        order.id,
      ]);
    };

    detail = await saveOrder({
      payment_method_id: paymentMethod.id,
      address_id: address.id,
      delivery_period_id: period.id,
      delivery_date: '2026-04-10',
      prepare_start_date: '2026-04-09',
      customer_notes: 'ملاحظة الزبون',
      delivery_responsible_note: 'عند الباب',
    });
    boundaryEnd = await saveOrder({});
    beforeWindow = await saveOrder({});
    afterWindow = await saveOrder({});
    eventOrder = await saveOrder({
      order_type: 'event',
      status: 'preparing',
      is_scheduled: true,
    });
    giftOrder = await saveOrder({ is_gift: true, payment_status: 'paid' });
    shippingOrder = await saveOrder({
      order_type: 'shipping',
      customer_id: customerB.id,
    });
    tieLow = await saveOrder({
      customer_id: customerB.id,
      delivery_date: '2026-07-02',
      prepare_start_date: '2026-07-01',
    });
    tieHigh = await saveOrder({
      customer_id: customerB.id,
      delivery_date: '2026-07-02',
      prepare_start_date: '2026-07-01',
    });

    await stamp(detail, '2026-03-01T00:00:00.000Z');
    await stamp(boundaryEnd, '2026-03-01T23:59:59.000Z');
    await stamp(beforeWindow, '2026-02-28T23:59:59.000Z');
    await stamp(afterWindow, '2026-03-02T00:00:00.000Z');
    await stamp(eventOrder, '2026-06-01T00:00:00.000Z');
    await stamp(giftOrder, '2026-06-02T00:00:00.000Z');
    await stamp(shippingOrder, '2026-06-03T00:00:00.000Z');
    await stamp(tieLow, '2026-07-01T00:00:00.000Z');
    await stamp(tieHigh, '2026-07-01T00:00:00.000Z');

    await db.getRepository(OrderItem).save({
      order_id: detail.id,
      product_id: product.id,
      product_name: 'مربى',
      quantity: '2',
      unit_price: '5.00',
    });
    await db.getRepository(OrderStatusHistory).save({
      order_id: detail.id,
      status: 'pending',
      changed_by: customerA.id,
      note: null,
    });
    await db.getRepository(OrderShippingDetail).save({
      order_id: detail.id,
      shipping_country_id: country.id,
      recipient_city: 'عمّان',
      recipient_name: 'هدى',
      recipient_phone: '+962790000000',
      recipient_address: 'شارع',
      preferred_send_date: '2026-12-03',
      shipping_company_name: 'بريد',
      tracking_number: 'TRK-1',
    });
    await db.getRepository(OrderEventDetail).save({
      order_id: detail.id,
      event_type: 'birthday',
      event_date: '2026-12-04',
      event_time: '18:30:00',
      guests_count: 20,
      delivery_zone_id: zone.id,
      event_address: 'قاعة',
      contact_phone: '+963944000000',
    });
    await db.getRepository(OrderGiftDetail).save({
      order_id: detail.id,
      recipient_name: 'سامي',
      recipient_phone: '+963955000002',
      recipient_delivery_zone_id: zone.id,
      recipient_address: 'بيت',
      wrapping_type: 'قماش',
      card_message: 'مبروك',
      sender_name: 'لينا',
      hide_sender: false,
    });
    await db.getRepository(PaymentTransaction).save({
      order_id: detail.id,
      subscription_id: null,
      payment_method_id: paymentMethod.id,
      gateway_reference: `admin-orders-${suffix}`,
      amount: '15.00',
      status: 'succeeded',
      failure_reason: null,
    });
    await db.getRepository(Refund).save({
      order_id: detail.id,
      subscription_id: null,
      amount: '1.00',
      reason: 'جزء',
      recorded_by: viewer.id,
      recorded_at: new Date('2026-03-02T00:00:00.000Z'),
    });
  }, 60_000);

  afterAll(async () => {
    try {
      if (db?.isInitialized && grandma?.id) {
        const orders = `(SELECT id FROM orders WHERE grandma_id = $1)`;
        await db.query(`DELETE FROM refunds WHERE order_id IN ${orders}`, [
          grandma.id,
        ]);
        await db.query(
          `DELETE FROM payment_transactions WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(
          `DELETE FROM order_status_histories WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(`DELETE FROM order_items WHERE order_id IN ${orders}`, [
          grandma.id,
        ]);
        await db.query(
          `DELETE FROM order_gift_details WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(
          `DELETE FROM order_event_details WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(
          `DELETE FROM order_shipping_details WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(`DELETE FROM orders WHERE grandma_id = $1`, [
          grandma.id,
        ]);
      }
      const userIds = [customerA, customerB, viewer, editor].flatMap(
        (user) => user?.id ?? [],
      );
      if (db?.isInitialized && userIds.length) {
        await db.query(
          `DELETE FROM user_permissions WHERE user_id = ANY($1::int[])`,
          [userIds],
        );
        await db.query(`DELETE FROM addresses WHERE user_id = ANY($1::int[])`, [
          userIds,
        ]);
        await db.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [
          userIds,
        ]);
      }
      if (db?.isInitialized) {
        if (product?.id) await db.getRepository(Product).delete(product.id);
        if (category?.id) await db.getRepository(Category).delete(category.id);
        if (grandma?.id) await db.getRepository(Grandma).delete(grandma.id);
        if (period?.id)
          await db.getRepository(DeliveryPeriod).delete(period.id);
        if (paymentMethod?.id)
          await db.getRepository(PaymentMethod).delete(paymentMethod.id);
        if (country?.id)
          await db.getRepository(ShippingCountry).delete(country.id);
        if (zone?.id) await db.getRepository(DeliveryZone).delete(zone.id);
      }
    } finally {
      await app?.close();
      if (mediaDirectory)
        await rm(mediaDirectory, { recursive: true, force: true });
    }
  });

  it('rejects anonymous and unauthorized readers', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/orders').expect(401);
    await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${detail.id}`)
      .expect(401);
    for (const token of [customerAToken, editorToken]) {
      const list = await request(app.getHttpServer())
        .get('/api/v1/admin/orders')
        .set(auth(token))
        .expect(403);
      const detailResponse = await request(app.getHttpServer())
        .get(`/api/v1/admin/orders/${detail.id}`)
        .set(auth(token))
        .expect(403);
      expect(list.body.error.code).toBe('FORBIDDEN');
      expect(detailResponse.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('rejects an oversized limit and a sort outside the allowlist', async () => {
    const limit = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .query({ limit: 101 })
      .set(auth(viewerToken))
      .expect(422);
    const sort = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .query({ sort: 'id; drop table orders' })
      .set(auth(viewerToken))
      .expect(422);
    expect(limit.body.error.code).toBe('VALIDATION_ERROR');
    expect(sort.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('lists with default pagination, every order type, and an empty match', async () => {
    const page = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .query({ grandma_id: grandma.id })
      .set(auth(viewerToken))
      .expect(200);
    expect(page.body.meta).toMatchObject({
      page: 1,
      limit: 20,
      total: 9,
      total_pages: 1,
    });
    const rows = page.body.data as Array<{
      id: string;
      order_type: string;
      is_gift: boolean;
    }>;
    expect(new Set(rows.map((row) => row.order_type))).toEqual(
      new Set(['regular', 'shipping', 'event']),
    );
    expect(rows.some((row) => row.is_gift)).toBe(true);

    const empty = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .query({ customer_id: viewer.id })
      .set(auth(viewerToken))
      .expect(200);
    expect(empty.body).toEqual({
      data: [],
      meta: { page: 1, limit: 20, total: 0, total_pages: 0 },
    });

    const beyond = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .query({ grandma_id: grandma.id, page: 3 })
      .set(auth(viewerToken))
      .expect(200);
    expect(beyond.body.data).toEqual([]);
    expect(beyond.body.meta).toMatchObject({
      page: 3,
      total: 9,
      total_pages: 1,
    });
  });

  it('applies each documented filter and inclusive created_at dates', async () => {
    const server = app.getHttpServer();
    const ids = async (query: Record<string, string | number | boolean>) => {
      const response = await request(server)
        .get('/api/v1/admin/orders')
        .query({ grandma_id: grandma.id, ...query })
        .set(auth(viewerToken))
        .expect(200);
      return (response.body.data as Array<{ id: string }>)
        .map((row) => row.id)
        .sort();
    };

    expect(await ids({ status: 'preparing' })).toEqual([String(eventOrder.id)]);
    expect(await ids({ payment_status: 'paid' })).toEqual([
      String(giftOrder.id),
    ]);
    expect(await ids({ order_type: 'shipping' })).toEqual([
      String(shippingOrder.id),
    ]);
    expect(await ids({ order_type: 'event' })).toEqual([String(eventOrder.id)]);
    expect(await ids({ customer_id: customerA.id })).not.toContain(
      String(shippingOrder.id),
    );
    expect(await ids({ is_scheduled: true })).toEqual([String(eventOrder.id)]);
    expect(await ids({ is_gift: true })).toEqual([String(giftOrder.id)]);
    expect(await ids({ is_gift: false })).not.toContain(String(giftOrder.id));
    expect(
      await ids({ date_from: '2026-03-01', date_to: '2026-03-01' }),
    ).toEqual([String(detail.id), String(boundaryEnd.id)].sort());
    expect(await ids({ date_from: '2026-03-02' })).not.toContain(
      String(detail.id),
    );
    expect(await ids({ date_to: '2026-02-28' })).toEqual([
      String(beforeWindow.id),
    ]);
  });

  it.each([
    'created_at_desc',
    'created_at_asc',
    'delivery_date',
    'prepare_start_date',
  ])('breaks %s ties with id descending', async (sort) => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .query({ customer_id: customerB.id, sort, limit: 10 })
      .set(auth(viewerToken))
      .expect(200);
    const ids = (response.body.data as Array<{ id: string }>).map(
      (row) => row.id,
    );
    const ties = ids.filter(
      (id) => id === String(tieLow.id) || id === String(tieHigh.id),
    );
    expect(ties).toEqual([String(tieHigh.id), String(tieLow.id)]);
  });

  it('returns the admin detail for another customer and keeps the customer payload free of the admin note', async () => {
    const adminResponse = await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${detail.id}`)
      .set(auth(viewerToken))
      .expect(200);
    expect(adminResponse.body).toMatchObject({
      id: String(detail.id),
      customer: { id: String(customerA.id), phone: customerA.phone },
      delivery_responsible_note: 'عند الباب',
      grandma_contact: {
        admin_phone: '+963955000001',
        order_hours_from: '08:00',
        order_hours_to: '14:00',
      },
      address: { delivery_zone: { id: String(zone.id) } },
      shipping: {
        tracking_number: 'TRK-1',
        shipping_country: { id: String(country.id) },
      },
      event: { event_type: 'birthday', event_time: '18:30' },
      gift: { wrapping_type: 'قماش' },
      payment_method: {
        id: String(paymentMethod.id),
        type: 'cash_on_delivery',
      },
      payment_transactions: [
        { gateway_reference: `admin-orders-${suffix}`, amount: 15 },
      ],
      refunds: [{ reason: 'جزء', recorded_by: String(viewer.id) }],
    });
    expect(adminResponse.body.timeline).toEqual([
      expect.objectContaining({
        status: 'pending',
        changed_by: String(customerA.id),
      }),
    ]);
    expect(JSON.stringify(adminResponse.body)).not.toContain(passwordHash);
    expect(JSON.stringify(adminResponse.body)).not.toContain('password_hash');

    const missing = await request(app.getHttpServer())
      .get('/api/v1/admin/orders/2147483647')
      .set(auth(viewerToken))
      .expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');

    const customerResponse = await request(app.getHttpServer())
      .get(`/api/v1/orders/${detail.id}`)
      .set(auth(customerAToken))
      .expect(200);
    expect(customerResponse.body).not.toHaveProperty(
      'delivery_responsible_note',
    );
    expect(customerResponse.body.id).toBe(String(detail.id));
    expect(JSON.stringify(customerResponse.body)).not.toContain('عند الباب');

    await request(app.getHttpServer())
      .get(`/api/v1/orders/${detail.id}`)
      .set(auth(customerBToken))
      .expect(404);
  });
});
