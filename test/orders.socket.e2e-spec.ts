import { vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.REDIS_URL ??= 'redis://127.0.0.1:16379';
  process.env.JWT_ACCESS_SECRET ??= '0123456789abcdef0123456789abcdef';
  process.env.SMS_PROVIDER ??= 'console';
  process.env.PUBLIC_WEB_ORIGIN ??= 'https://monat.example.test';
});

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../project/src/app.module.js';
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../project/src/common/filters/http-exception.filter.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { ActivityLog } from '../project/src/modules/identity/entities/activity-log.entity.js';
import { Permission } from '../project/src/modules/identity/entities/permission.entity.js';
import { UserPermission } from '../project/src/modules/identity/entities/user-permission.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import { TokenService } from '../project/src/modules/identity/auth/token.service.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'));
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Order Socket.IO E2E requires a configured _test database');
}

(configured ? describe : describe.skip)('order status Socket.IO E2E', () => {
  let app: INestApplication;
  let db: DataSource;
  let origin: string;
  let customer: User;
  let otherCustomer: User;
  let viewer: User;
  let unprivilegedAdmin: User;
  let superAdmin: User;
  let order: Order;
  let paymentOrder: Order;
  let cashMethod: PaymentMethod;
  const tokens = new Map<number, string>();
  const sockets: Socket[] = [];

  const auth = (user: User) => ({ Authorization: `Bearer ${tokens.get(user.id)}` });

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0, '127.0.0.1');
    origin = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    db = app.get(DataSource);

    const staleActors = (await db.query(`SELECT id FROM users WHERE first_name = 'اختبار' AND last_name = 'Socket'`)).map((row: { id: number }) => row.id);
    if (staleActors.length) {
      await db.query('DELETE FROM activity_logs WHERE user_id = ANY($1::int[])', [staleActors]);
      await db.query('DELETE FROM users WHERE id = ANY($1::int[])', [staleActors]);
    }

    const tokensService = app.get(TokenService);
    const tokenFor = (user: User) => tokensService.signAccessToken({ sub: user.id, role: user.role });
    const users = db.getRepository(User);
    const suffix = randomUUID();
    const person = { first_name: 'اختبار', last_name: 'Socket', status: UserStatus.ACTIVE, password_hash: suffix };
    customer = await users.save({ ...person, role: UserRole.CUSTOMER, phone: `+963${Date.now().toString().slice(-9)}` });
    otherCustomer = await users.save({ ...person, role: UserRole.CUSTOMER, phone: `+964${Date.now().toString().slice(-9)}` });
    viewer = await users.save({ ...person, role: UserRole.ADMIN, phone: `+965${Date.now().toString().slice(-9)}` });
    unprivilegedAdmin = await users.save({ ...person, role: UserRole.ADMIN, phone: `+966${Date.now().toString().slice(-9)}` });
    superAdmin = await users.save({ ...person, role: UserRole.SUPER_ADMIN, phone: `+967${Date.now().toString().slice(-9)}` });
    for (const user of [customer, otherCustomer, viewer, unprivilegedAdmin, superAdmin]) tokens.set(user.id, tokenFor(user));

    await db.getRepository(Permission).createQueryBuilder().insert().values([
      { key: 'orders.view' },
      { key: 'orders.update_status' },
      { key: 'orders.manage_payment_shipping' },
    ]).orIgnore().execute();
    const permissions = await db.getRepository(Permission).findBy([
      { key: 'orders.view' },
      { key: 'orders.update_status' },
      { key: 'orders.manage_payment_shipping' },
    ]);
    await db.getRepository(UserPermission).save(permissions.map(({ id }) => ({ user_id: viewer.id, permission_id: id })));

    const grandma = await db.getRepository(Grandma).save({ name: `socket-${suffix}`, status: 'active' });
    cashMethod = await db.getRepository(PaymentMethod).save({ name: `socket-cash-${suffix}`, type: 'cash_on_delivery' });
    order = await db.getRepository(Order).save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular',
      status: 'confirmed',
      payment_status: 'paid',
      subtotal: '10.00',
      fee_amount: '0.00',
      total_amount: '10.00',
      customer_notes: 'private customer note',
      delivery_responsible_note: 'private admin note',
    });
    await db.getRepository(OrderStatusHistory).save({ order_id: order.id, status: 'confirmed', changed_by: null, note: null });
    paymentOrder = await db.getRepository(Order).save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular',
      status: 'confirmed',
      payment_status: 'unpaid',
      payment_method_id: cashMethod.id,
      subtotal: '10.00',
      fee_amount: '0.00',
      total_amount: '10.00',
    });
  }, 60_000);

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    if (db?.isInitialized) {
      if (order?.id) await db.getRepository(Order).delete({ id: order.id });
      if (paymentOrder?.id) await db.getRepository(Order).delete({ id: paymentOrder.id });
      if (cashMethod?.id) await db.getRepository(PaymentMethod).delete({ id: cashMethod.id });
      const userIds = [customer?.id, otherCustomer?.id, viewer?.id, unprivilegedAdmin?.id, superAdmin?.id].filter((id): id is number => id !== undefined);
      if (userIds.length) await db.getRepository(ActivityLog).createQueryBuilder().delete().where('user_id IN (:...userIds)', { userIds }).execute();
      if (customer?.id) await db.getRepository(User).delete({ id: customer.id });
      if (otherCustomer?.id) await db.getRepository(User).delete({ id: otherCustomer.id });
      if (viewer?.id) await db.getRepository(User).delete({ id: viewer.id });
      if (unprivilegedAdmin?.id) await db.getRepository(User).delete({ id: unprivilegedAdmin.id });
      if (superAdmin?.id) await db.getRepository(User).delete({ id: superAdmin.id });
      if (order?.grandma_id) await db.getRepository(Grandma).delete({ id: order.grandma_id });
    }
    await app?.close();
  });

  function connect(namespace: string, token: string): Socket {
    const socket = io(`${origin}${namespace}`, { auth: { token }, autoConnect: false, reconnection: false, transports: ['websocket'] });
    sockets.push(socket);
    socket.connect();
    return socket;
  }

  async function connected(socket: Socket): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
  }

  async function expectNoStatus(socket: Socket): Promise<void> {
    const gotEvent = await new Promise<boolean>((resolve) => {
      socket.once('order.status.updated', () => resolve(true));
      setTimeout(() => resolve(false), 150);
    });
    expect(gotEvent).toBe(false);
  }

  it('authenticates, authorizes room subscriptions, and emits only committed status transitions after REST mutation', async () => {
    const invalid = connect('/orders', 'not-a-jwt');
    const invalidError = await new Promise<Error>((resolve) => invalid.once('connect_error', resolve));
    expect((invalidError as Error & { data?: { code?: string } }).data?.code).toBe('UNAUTHORIZED');

    const customerSocket = connect('/orders', tokens.get(customer.id)!);
    const viewerSocket = connect('/orders', tokens.get(viewer.id)!);
    const superAdminSocket = connect('/orders', tokens.get(superAdmin.id)!);
    const otherCustomerSocket = connect('/orders', tokens.get(otherCustomer.id)!);
    const unprivilegedSocket = connect('/orders', tokens.get(unprivilegedAdmin.id)!);
    const notificationSocket = connect('/notifications', tokens.get(customer.id)!);
    await Promise.all([customerSocket, viewerSocket, superAdminSocket, otherCustomerSocket, unprivilegedSocket, notificationSocket].map(connected));

    const subscribe = (socket: Socket, id: string) => new Promise<Record<string, unknown>>((resolve) => {
      socket.emit('order.subscribe', { order_id: id }, resolve);
    });
    for (const socket of [customerSocket, viewerSocket, superAdminSocket]) {
      expect(await subscribe(socket, String(order.id))).toEqual({ ok: true });
    }
    for (const socket of [otherCustomerSocket, unprivilegedSocket]) {
      expect(await subscribe(socket, String(order.id))).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    }
    expect(await subscribe(customerSocket, '2147483648')).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' });
    for (const socket of [customerSocket, viewerSocket, superAdminSocket]) {
      expect(await subscribe(socket, String(paymentOrder.id))).toEqual({ ok: true });
    }

    const customerEvent = new Promise<Record<string, unknown>>((resolve) => customerSocket.once('order.status.updated', resolve));
    const viewerEvent = new Promise<Record<string, unknown>>((resolve) => viewerSocket.once('order.status.updated', resolve));
    const superAdminEvent = new Promise<Record<string, unknown>>((resolve) => superAdminSocket.once('order.status.updated', resolve));
    const notificationChanged = new Promise<void>((resolve) => notificationSocket.once('notifications.changed', resolve));

    const rollbackRunner = db.createQueryRunner();
    await rollbackRunner.connect();
    try {
      await rollbackRunner.startTransaction();
      await rollbackRunner.query(`UPDATE orders SET status = 'preparing' WHERE id = $1`, [order.id]);
      await rollbackRunner.query(
        `INSERT INTO order_status_histories (order_id, status, changed_by, note) VALUES ($1, 'preparing', NULL, NULL)`,
        [order.id],
      );
      await expectNoStatus(customerSocket);
      await rollbackRunner.rollbackTransaction();
    } finally {
      if (rollbackRunner.isTransactionActive) await rollbackRunner.rollbackTransaction();
      await rollbackRunner.release();
    }
    await expectNoStatus(customerSocket);

    const response = await request(app.getHttpServer())
      .post(`/api/v1/admin/orders/${order.id}/status`)
      .set(auth(viewer))
      .send({ status: 'preparing', note: 'test transition' })
      .expect(200);
    expect(response.body.status).toBe('preparing');

    const [event, adminEvent, superEvent] = await Promise.all([customerEvent, viewerEvent, superAdminEvent]);
    await notificationChanged;
    const expected = { order_id: String(order.id), status: 'preparing', payment_status: 'paid', changed_at: expect.any(String) };
    expect(event).toEqual(expected);
    expect(adminEvent).toEqual(expected);
    expect(superEvent).toEqual(expected);
    expect(Object.keys(event).sort()).toEqual(['changed_at', 'order_id', 'payment_status', 'status']);
    expect(Date.parse(String(event.changed_at))).not.toBeNaN();
    await expectNoStatus(otherCustomerSocket);
    await expectNoStatus(unprivilegedSocket);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/orders/${paymentOrder.id}`)
      .set(auth(viewer))
      .send({ payment_status: 'paid' })
      .expect(200);
    await Promise.all([customerSocket, viewerSocket, superAdminSocket].map(expectNoStatus));
    expect((await db.getRepository(Order).findOneByOrFail({ id: paymentOrder.id })).payment_status).toBe('paid');

    customerSocket.disconnect();
    const viewPermission = await db.getRepository(Permission).findOneByOrFail({ key: 'orders.view' });
    await db.getRepository(UserPermission).delete({ user_id: viewer.id, permission_id: viewPermission.id });
    expect(await subscribe(viewerSocket, String(order.id))).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${order.id}`)
      .set(auth(viewer))
      .expect(403);

    const superAdminReadyEvent = new Promise<Record<string, unknown>>((resolve) => superAdminSocket.once('order.status.updated', resolve));
    await request(app.getHttpServer())
      .post(`/api/v1/admin/orders/${order.id}/status`)
      .set(auth(viewer))
      .send({ status: 'ready' })
      .expect(200);
    expect(await superAdminReadyEvent).toMatchObject({ order_id: String(order.id), status: 'ready', payment_status: 'paid' });
    await expectNoStatus(viewerSocket);

    customerSocket.connect();
    await connected(customerSocket);
    expect(await subscribe(customerSocket, String(order.id))).toEqual({ ok: true });
    const refetchedOrder = await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.id}`)
      .set(auth(customer))
      .expect(200);
    expect(refetchedOrder.body.status).toBe('ready');
  }, 30_000);
});
