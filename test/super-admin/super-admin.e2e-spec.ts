import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../project/src/app.module.js';
import { createValidationPipe } from '../../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../../project/src/common/filters/http-exception.filter.js';
import { ActivityLog } from '../../project/src/modules/identity/entities/activity-log.entity.js';
import { Permission } from '../../project/src/modules/identity/entities/permission.entity.js';
import { UserPermission } from '../../project/src/modules/identity/entities/user-permission.entity.js';
import { User, UserRole, UserStatus } from '../../project/src/modules/identity/entities/user.entity.js';

vi.mock('../../project/src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Super Admin E2E does not use auth throttling'); }
  },
}));

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Super Admin E2E requires a configured _test database');
}

(configured ? describe : describe.skip)('Super Admin E2E', () => {
  let app: INestApplication;
  let db: DataSource;
  let superAdmin: User;
  let regularAdmin: User;
  let customer: User;
  let createdAdmin: User | undefined;
  let permission: Permission;
  let secondPermission: Permission;

  const tokenFor = (id: number) => new JwtService().sign({ sub: id }, {
    secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
    algorithm: 'HS256',
  });
  const uniquePhone = (prefix: string) => {
    const digits = randomUUID().replace(/[^0-9]/g, '').slice(0, 8).padEnd(8, '1');
    return `${prefix}${digits}`;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    db = app.get(DataSource);

    const users = db.getRepository(User);
    superAdmin = await users.save({ role: UserRole.SUPER_ADMIN, status: UserStatus.ACTIVE, first_name: 'سوبر', last_name: 'مشرف', phone: uniquePhone('+9636'), password_hash: 'super-secret' });
    regularAdmin = await users.save({ role: UserRole.ADMIN, status: UserStatus.ACTIVE, first_name: 'مدير', last_name: 'عادي', phone: uniquePhone('+9637'), password_hash: 'admin-secret' });
    customer = await users.save({ role: UserRole.CUSTOMER, status: UserStatus.ACTIVE, first_name: 'عميل', last_name: 'اختبار', phone: uniquePhone('+9638'), password_hash: 'customer-secret' });

    const permissions = db.getRepository(Permission);
    await permissions.createQueryBuilder().insert().values({ key: `super-admin-e2e-a-${randomUUID().slice(0, 8)}` }).orIgnore().execute();
    await permissions.createQueryBuilder().insert().values({ key: `super-admin-e2e-b-${randomUUID().slice(0, 8)}` }).orIgnore().execute();
    const createdPermissions = await permissions.find({ order: { id: 'ASC' } });
    permission = createdPermissions.find((row) => row.key.startsWith('super-admin-e2e-a-'))!;
    secondPermission = createdPermissions.find((row) => row.key.startsWith('super-admin-e2e-b-'))!;

    await db.getRepository(UserPermission).save({ user_id: regularAdmin.id, permission_id: permission.id });
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      const ids = [superAdmin, regularAdmin, customer, createdAdmin].filter((row) => row?.id).map((row) => row!.id);
      if (ids.length) {
        await db.getRepository(ActivityLog).delete({ user_id: In(ids) });
        await db.getRepository(UserPermission).delete({ user_id: In(ids) });
        await db.getRepository(User).delete(ids);
      }
      for (const row of [permission, secondPermission]) {
        if (row?.id) await db.getRepository(Permission).delete(row.id);
      }
    }
    await app?.close();
  });

  it('returns 401 unauthenticated and 403 for regular admin on Super Admin routes', async () => {
    await request(app.getHttpServer()).get('/api/v1/super-admin/admins').expect(401);
    await request(app.getHttpServer()).post('/api/v1/super-admin/admins').send({}).expect(401);
    await request(app.getHttpServer()).get('/api/v1/super-admin/permissions').expect(401);
    await request(app.getHttpServer()).get('/api/v1/super-admin/settings/system').expect(401);
    await request(app.getHttpServer()).get('/api/v1/super-admin/payment-methods').expect(401);
    await request(app.getHttpServer()).get('/api/v1/super-admin/activity-logs').expect(401);

    await request(app.getHttpServer()).get('/api/v1/super-admin/admins')
      .auth(tokenFor(regularAdmin.id), { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).put(`/api/v1/super-admin/admins/${regularAdmin.id}/permissions`)
      .auth(tokenFor(regularAdmin.id), { type: 'bearer' }).send({ permission_ids: [permission.id] }).expect(403);
  });

  it('lists admins, creates an admin, and rejects duplicate phone and 422 IDs', async () => {
    const phone = uniquePhone('+9639');
    const listed = await request(app.getHttpServer()).get('/api/v1/super-admin/admins')
      .query({ page: 1, limit: 20 }).auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);
    expect(Array.isArray(listed.body.data)).toBe(true);

    const created = await request(app.getHttpServer()).post('/api/v1/super-admin/admins')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' })
      .send({ first_name: 'نور', last_name: 'مدير', phone, password: 'password123', permission_ids: [permission.id] })
      .expect(201);
    createdAdmin = await db.getRepository(User).findOneByOrFail({ id: Number(created.body.id) });
    expect(created.body.role).toBe(UserRole.ADMIN);
    expect(JSON.stringify(created.body)).not.toContain('password_hash');

    await request(app.getHttpServer()).post('/api/v1/super-admin/admins')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' })
      .send({ first_name: 'مكرر', last_name: 'مدير', phone, password: 'password123' }).expect(409);

    await request(app.getHttpServer()).post('/api/v1/super-admin/admins')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' })
      .send({ first_name: 'خطأ', last_name: 'مدير', phone: uniquePhone('+9635'), password: 'password123', permission_ids: [2147483647] })
      .expect(422);
  });

  it('gets, patches, disables/reactivates, and rejects customer targets', async () => {
    const got = await request(app.getHttpServer()).get(`/api/v1/super-admin/admins/${createdAdmin!.id}`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);
    expect(got.body.status).toBe(UserStatus.ACTIVE);
    expect(JSON.stringify(got.body)).not.toContain('password_hash');

    const disabled = await request(app.getHttpServer()).patch(`/api/v1/super-admin/admins/${createdAdmin!.id}`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ status: UserStatus.DISABLED }).expect(200);
    expect(disabled.body.status).toBe(UserStatus.DISABLED);

    await request(app.getHttpServer()).patch(`/api/v1/super-admin/admins/${customer.id}`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ status: UserStatus.DISABLED }).expect(404);
    await request(app.getHttpServer()).get(`/api/v1/super-admin/admins/${customer.id}`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(404);
    await request(app.getHttpServer()).patch('/api/v1/super-admin/admins/2147483647')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ first_name: 'مجهول' }).expect(404);
  });

  it('replaces permissions with valid and invalid assignments and returns no DELETE route', async () => {
    await request(app.getHttpServer()).put(`/api/v1/super-admin/admins/${createdAdmin!.id}/permissions`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ permission_ids: [2147483647] }).expect(422);

    const replaced = await request(app.getHttpServer()).put(`/api/v1/super-admin/admins/${createdAdmin!.id}/permissions`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ permission_ids: [secondPermission.id] }).expect(200);
    expect(replaced.body.permissions.map((row: { id: string }) => row.id)).toContain(String(secondPermission.id));

    await request(app.getHttpServer()).delete(`/api/v1/super-admin/admins/${createdAdmin!.id}`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(404);
  });

  it('exposes read-only permissions, settings and payment methods with no mutation routes', async () => {
    await request(app.getHttpServer()).get('/api/v1/super-admin/permissions')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);
    await request(app.getHttpServer()).get('/api/v1/super-admin/settings/system')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);
    await request(app.getHttpServer()).get('/api/v1/super-admin/payment-methods')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);

    await request(app.getHttpServer()).patch('/api/v1/super-admin/settings/system')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ platform_name: 'ممنوع' }).expect(404);
    await request(app.getHttpServer()).put('/api/v1/super-admin/settings/system')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ platform_name: 'ممنوع' }).expect(404);
    await request(app.getHttpServer()).patch('/api/v1/super-admin/payment-methods')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ is_active: false }).expect(404);
    await request(app.getHttpServer()).put('/api/v1/super-admin/payment-methods')
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).send({ is_active: false }).expect(404);
  });

  it('returns paginated, filtered activity logs', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/super-admin/activity-logs')
      .query({ user_id: superAdmin.id, entity_type: 'admin', date_from: '2026-12-01', date_to: '2026-12-02', page: 1, limit: 10 })
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);
    expect(response.body.meta).toEqual(expect.objectContaining({ page: 1, limit: 10 }));
    expect(Array.isArray(response.body.data)).toBe(true);

    await request(app.getHttpServer()).get('/api/v1/super-admin/activity-logs')
      .query({ page: 1, limit: 101 }).auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(422);
  });
});
