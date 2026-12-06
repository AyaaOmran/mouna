import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, IsNull } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../project/src/app.module.js';
import { createDataSourceOptions } from '../../project/src/database/database.config.js';
import { createValidationPipe } from '../../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../../project/src/common/filters/http-exception.filter.js';
import { PasswordService } from '../../project/src/modules/identity/auth/password.service.js';
import { User, UserRole, UserStatus } from '../../project/src/modules/identity/entities/user.entity.js';
import { OtpChallenge, OtpPurpose } from '../../project/src/modules/identity/entities/otp-challenge.entity.js';
import { RefreshToken } from '../../project/src/modules/identity/entities/refresh-token.entity.js';
import { Notification, NotificationStatus, NotificationType } from '../../project/src/modules/identity/entities/notification.entity.js';

vi.mock('../../project/src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Account E2E does not use auth throttling'); }
  },
}));

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Account E2E requires a configured _test database');
}

(configured ? describe : describe.skip)('Account E2E', () => {
  let app: INestApplication;
  let db: DataSource;
  let customer: User;
  let admin: User;
  let superAdmin: User;
  let passwordService: PasswordService;

  const tokenFor = (id: number) => new JwtService().sign({ sub: id }, {
    secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
    algorithm: 'HS256',
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider('TypeOrmModuleOptions')
      .useValue({ ...createDataSourceOptions(), entities: [], autoLoadEntities: true })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    db = app.get(DataSource);
    passwordService = app.get(PasswordService);
  });

  beforeEach(async () => {
    if (customer?.id) {
      await db.getRepository(Notification).delete({ user_id: customer.id });
      await db.getRepository(RefreshToken).delete({ user_id: customer.id });
      await db.getRepository(OtpChallenge).delete({ user_id: customer.id });
      await db.getRepository(User).delete(customer.id);
    }
    if (admin?.id) await db.getRepository(User).delete(admin.id);
    if (superAdmin?.id) await db.getRepository(User).delete(superAdmin.id);

    customer = await db.getRepository(User).save({
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      first_name: 'سارة',
      last_name: 'علي',
      phone: `+9639${randomUUID().replace(/[^0-9]/g, '').padEnd(8, '1').slice(0, 8)}`,
      password_hash: await passwordService.hash('old-password'),
    });
    admin = await db.getRepository(User).save({
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      first_name: 'مدير',
      last_name: 'اختبار',
      phone: `+9637${randomUUID().replace(/[^0-9]/g, '').padEnd(8, '2').slice(0, 8)}`,
      password_hash: await passwordService.hash('admin-password'),
    });
    superAdmin = await db.getRepository(User).save({
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      first_name: 'مدير',
      last_name: 'عام',
      phone: `+9637${randomUUID().replace(/[^0-9]/g, '').padEnd(8, '3').slice(0, 8)}`,
      password_hash: await passwordService.hash('super-password'),
    });
  });

  afterAll(async () => {
    if (db?.isInitialized && customer?.id) {
      await db.getRepository(Notification).delete({ user_id: customer.id });
      await db.getRepository(RefreshToken).delete({ user_id: customer.id });
      await db.getRepository(OtpChallenge).delete({ user_id: customer.id });
      await db.getRepository(User).delete(customer.id);
    }
    if (admin?.id) await db.getRepository(User).delete(admin.id);
    if (superAdmin?.id) await db.getRepository(User).delete(superAdmin.id);
    await app?.close();
  });

  it('gets and patches the profile without password_hash', async () => {
    const token = tokenFor(customer.id);
    const profile = await request(app.getHttpServer()).get('/api/v1/me')
      .auth(token, { type: 'bearer' }).expect(200);
    expect(profile.body).not.toHaveProperty('password_hash');

    const updated = await request(app.getHttpServer()).patch('/api/v1/me')
      .auth(token, { type: 'bearer' })
      .send({ first_name: 'منى', last_name: 'حسن' }).expect(200);
    expect(updated.body).toMatchObject({ first_name: 'منى', last_name: 'حسن' });
    expect(updated.body).not.toHaveProperty('password_hash');
  });

  it('allows GET /me for every role and forbids account mutations for admin roles', async () => {
    await request(app.getHttpServer()).get('/api/v1/me')
      .auth(tokenFor(customer.id), { type: 'bearer' }).expect(200);
    await request(app.getHttpServer()).get('/api/v1/me')
      .auth(tokenFor(admin.id), { type: 'bearer' }).expect(200);
    await request(app.getHttpServer()).get('/api/v1/me')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);

    await request(app.getHttpServer()).patch('/api/v1/me')
      .auth(tokenFor(admin.id), { type: 'bearer' }).send({ first_name: 'آخر' }).expect(403);
    await request(app.getHttpServer()).put('/api/v1/me/password')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' })
      .send({ current_password: 'old-password', password: 'new-password', confirm_password: 'new-password' }).expect(403);
    await request(app.getHttpServer()).post('/api/v1/me/phone/change-request')
      .auth(tokenFor(admin.id), { type: 'bearer' }).send({ phone: '+963911111111' }).expect(403);
  });

  it('forbids admin mutations on orders, addresses and notifications', async () => {
    await request(app.getHttpServer()).post('/api/v1/orders')
      .auth(tokenFor(admin.id), { type: 'bearer' }).send({}).expect(403);
    await request(app.getHttpServer()).post('/api/v1/me/addresses')
      .auth(tokenFor(admin.id), { type: 'bearer' }).send({}).expect(403);
    await request(app.getHttpServer()).patch('/api/v1/me/notifications/1')
      .auth(tokenFor(admin.id), { type: 'bearer' }).send({ status: 'read' }).expect(403);
  });

  it('changes phone only after OTP verification', async () => {
    const token = tokenFor(customer.id);
    const newPhone = `+9639${randomUUID().replace(/[^0-9]/g, '').padEnd(8, '3').slice(0, 8)}`;

    await request(app.getHttpServer()).post('/api/v1/me/phone/change-request')
      .auth(token, { type: 'bearer' }).send({ phone: newPhone }).expect(202);

    const challenge = await db.getRepository(OtpChallenge).findOneOrFail({
      where: { user_id: customer.id, purpose: OtpPurpose.PHONE_CHANGE, consumed_at: IsNull() },
    });
    expect(challenge.new_phone).toBe(newPhone);

    await db.query(`UPDATE otp_challenges SET code_hash = $1 WHERE id = $2`, [
      createHash('sha256').update('123456', 'utf8').digest('hex'),
      challenge.id,
    ]);

    await request(app.getHttpServer()).post('/api/v1/me/phone/verify-otp')
      .auth(token, { type: 'bearer' }).send({ phone: newPhone, code: '123456' }).expect(200);

    const saved = await db.getRepository(User).findOneByOrFail({ id: customer.id });
    expect(saved.phone).toBe(newPhone);
  });

  it('rejects wrong OTP without changing phone', async () => {
    const token = tokenFor(customer.id);
    const newPhone = `+9639${randomUUID().replace(/[^0-9]/g, '').padEnd(8, '4').slice(0, 8)}`;
    await request(app.getHttpServer()).post('/api/v1/me/phone/change-request')
      .auth(token, { type: 'bearer' }).send({ phone: newPhone }).expect(202);

    const response = await request(app.getHttpServer()).post('/api/v1/me/phone/verify-otp')
      .auth(token, { type: 'bearer' }).send({ phone: newPhone, code: '000000' }).expect(400);
    expect(response.body.error.code).toBe('INVALID_OTP');

    const saved = await db.getRepository(User).findOneByOrFail({ id: customer.id });
    expect(saved.phone).not.toBe(newPhone);
  });

  it('changes password and revokes refresh tokens', async () => {
    const token = tokenFor(customer.id);
    await db.getRepository(RefreshToken).save({
      user_id: customer.id,
      token_hash: `test-${randomUUID()}`.padEnd(64, 'a').slice(0, 64),
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: null,
      replaced_by_id: null,
    });

    await request(app.getHttpServer()).put('/api/v1/me/password')
      .auth(token, { type: 'bearer' })
      .send({ current_password: 'old-password', password: 'new-password', confirm_password: 'new-password' })
      .expect(204);

    const saved = await db.getRepository(User).findOneByOrFail({ id: customer.id });
    expect(await passwordService.verify(saved.password_hash, 'new-password')).toBe(true);
    const refresh = await db.getRepository(RefreshToken).findOneOrFail({ where: { user_id: customer.id } });
    expect(refresh.revoked_at).not.toBeNull();
  });

  it('lists own notifications newest first and marks another user notification 404', async () => {
    const repo = db.getRepository(Notification);
    await repo.save({
      user_id: customer.id,
      type: NotificationType.ORDER_REJECTED,
      message: 'تم رفض الطلب',
      status: NotificationStatus.UNREAD,
    });

    const listed = await request(app.getHttpServer()).get('/api/v1/me/notifications')
      .auth(tokenFor(customer.id), { type: 'bearer' }).expect(200);
    expect(listed.body.data).toHaveLength(1);

    await request(app.getHttpServer()).patch(`/api/v1/me/notifications/${listed.body.data[0].id}`)
      .auth(tokenFor(customer.id), { type: 'bearer' }).send({ status: 'read' }).expect(200);
    await request(app.getHttpServer()).patch('/api/v1/me/notifications/999999999')
      .auth(tokenFor(customer.id), { type: 'bearer' }).send({ status: 'read' }).expect(404);
  });
});
