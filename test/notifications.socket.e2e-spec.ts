import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import type { AddressInfo } from 'node:net';
import { randomInt } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import {
  Notification,
  NotificationStatus,
  NotificationType,
} from '../project/src/modules/identity/entities/notification.entity.js';
import {
  User,
  UserRole,
  UserStatus,
} from '../project/src/modules/identity/entities/user.entity.js';
import { TokenService } from '../project/src/modules/identity/auth/token.service.js';
import { NotificationsModule } from '../project/src/modules/notifications/notifications.module.js';
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test'));
const entityModules = import.meta.glob('../project/src/modules/**/*.entity.ts', {
  eager: true,
});
const allEntities = Object.values(entityModules).flatMap((module) =>
  Object.values(module as Record<string, unknown>),
);
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error(
    'Notification Socket.IO E2E requires a configured _test database',
  );
}

(configured ? describe : describe.skip)('notification Socket.IO E2E', () => {
  let app: INestApplication;
  let db: DataSource;
  let origin: string;
  let customer: User;
  let otherCustomer: User;
  let accessToken: string;
  let otherAccessToken: string;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
        TypeOrmModule.forRoot({
          ...createDataSourceOptions(),
          entities: allEntities,
        }),
        NotificationsModule,
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    await app.listen(0, '127.0.0.1');
    origin = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    db = app.get(DataSource);

    const users = db.getRepository(User);
    const suffix = randomInt(
      100_000_000_000_000,
      281_474_976_710_655,
    ).toString();
    customer = await users.save(
      users.create({
        role: UserRole.CUSTOMER,
        first_name: 'اختبار',
        last_name: 'إشعارات',
        phone: `+999${suffix}`,
        password_hash: `socket-test-${suffix}`,
        status: UserStatus.ACTIVE,
      }),
    );
    otherCustomer = await users.save(
      users.create({
        role: UserRole.CUSTOMER,
        first_name: 'اختبار',
        last_name: 'آخر',
        phone: `+888${suffix}`,
        password_hash: `socket-test-${suffix}`,
        status: UserStatus.ACTIVE,
      }),
    );
    const tokens = app.get(TokenService);
    accessToken = tokens.signAccessToken({
      sub: customer.id,
      role: customer.role,
    });
    otherAccessToken = tokens.signAccessToken({
      sub: otherCustomer.id,
      role: otherCustomer.role,
    });
  }, 60_000);

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    if (db?.isInitialized) {
      if (customer?.id)
        await db.getRepository(Notification).delete({ user_id: customer.id });
      if (otherCustomer?.id)
        await db
          .getRepository(Notification)
          .delete({ user_id: otherCustomer.id });
      if (customer?.id)
        await db.getRepository(User).delete({ id: customer.id });
      if (otherCustomer?.id)
        await db.getRepository(User).delete({ id: otherCustomer.id });
    }
    await app?.close();
  });

  function connect(token: string): Socket {
    const socket = io(`${origin}/notifications`, {
      auth: { token },
      autoConnect: false,
      reconnection: false,
      transports: ['websocket'],
    });
    sockets.push(socket);
    socket.connect();
    return socket;
  }

  async function expectNoNotification(socket: Socket): Promise<void> {
    const received = new Promise<boolean>((resolve) => {
      socket.once('notifications.changed', () => resolve(true));
      setTimeout(() => resolve(false), 150);
    });
    expect(await received).toBe(false);
  }

  it('authenticates JWTs, scopes rooms, emits only committed changes, and refetches read state over REST', async () => {
    const invalid = connect('not-a-jwt');
    const invalidError = await new Promise<Error>((resolve) =>
      invalid.once('connect_error', resolve),
    );
    expect(
      (invalidError as Error & { data?: { code?: string } }).data?.code,
    ).toBe('UNAUTHORIZED');

    const first = connect(accessToken);
    const second = connect(otherAccessToken);
    await Promise.all([
      new Promise<void>((resolve) => first.once('connect', resolve)),
      new Promise<void>((resolve) => second.once('connect', resolve)),
    ]);

    const rollbackRunner = db.createQueryRunner();
    await rollbackRunner.connect();
    try {
      await rollbackRunner.startTransaction();
      await rollbackRunner.query(
        `INSERT INTO notifications (user_id, type, message, status, order_id, subscription_id, subscription_delivery_id)
         VALUES ($1, $2, $3, $4, NULL, NULL, NULL)`,
        [
          customer.id,
          NotificationType.ORDER_STATUS_CHANGED,
          'تحديث اختبار',
          NotificationStatus.UNREAD,
        ],
      );
      await expectNoNotification(first);
      await rollbackRunner.rollbackTransaction();
    } finally {
      if (rollbackRunner.isTransactionActive)
        await rollbackRunner.rollbackTransaction();
      await rollbackRunner.release();
    }
    await expectNoNotification(first);

    let otherReceived = false;
    second.once('notifications.changed', () => {
      otherReceived = true;
    });
    let committedEvent = false;
    first.once('notifications.changed', () => {
      committedEvent = true;
    });

    const inserted = await db.getRepository(Notification).save(
      db.getRepository(Notification).create({
        user_id: customer.id,
        type: NotificationType.ORDER_STATUS_CHANGED,
        message: 'تحديث اختبار',
        status: NotificationStatus.UNREAD,
        order_id: null,
        subscription_id: null,
        subscription_delivery_id: null,
      }),
    );

    await vi.waitFor(
      async () => {
        const unreadResponse = await fetch(
          `${origin}/api/v1/me/notifications?status=unread&page=1&limit=1`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        expect(unreadResponse.status).toBe(200);
        expect(
          ((await unreadResponse.json()) as { meta: { total: number } }).meta
            .total,
        ).toBe(1);
      },
      { timeout: 5000, interval: 100 },
    );

    await vi.waitFor(() => expect(committedEvent).toBe(true), {
      timeout: 5000,
      interval: 100,
    });
    await expectNoNotification(second);
    expect(otherReceived).toBe(false);

    const readChange = new Promise<void>((resolve) =>
      first.once('notifications.changed', resolve),
    );
    const patchResponse = await fetch(
      `${origin}/api/v1/me/notifications/${inserted.id}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'read' }),
      },
    );
    expect(patchResponse.status).toBe(200);
    await readChange;

    const refreshed = await fetch(
      `${origin}/api/v1/me/notifications?status=unread&page=1&limit=1`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    expect(
      ((await refreshed.json()) as { meta: { total: number } }).meta.total,
    ).toBe(0);
    const readRow = await db
      .getRepository(Notification)
      .findOneByOrFail({ id: inserted.id });
    expect(readRow.status).toBe(NotificationStatus.READ);

    await db
      .getRepository(User)
      .update({ id: otherCustomer.id }, { status: UserStatus.DISABLED });
    const disabled = connect(otherAccessToken);
    const disabledError = await new Promise<Error>((resolve) =>
      disabled.once('connect_error', resolve),
    );
    expect(
      (disabledError as Error & { data?: { code?: string } }).data?.code,
    ).toBe('UNAUTHORIZED');
  }, 30_000);
});
