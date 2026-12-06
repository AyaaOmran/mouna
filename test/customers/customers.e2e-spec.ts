import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { createValidationPipe } from '../../src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter.js';
import { City } from '../../src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../../src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from '../helpers/address.fixture.js';
import { createTestDeliveryZone } from '../helpers/delivery-zone.fixture.js';
import { Address } from '../../src/modules/identity/entities/address.entity.js';
import { Permission } from '../../src/modules/identity/entities/permission.entity.js';
import { UserPermission } from '../../src/modules/identity/entities/user-permission.entity.js';
import { User, UserRole, UserStatus } from '../../src/modules/identity/entities/user.entity.js';

vi.mock('../../src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Customers E2E does not use auth throttling'); }
  },
}));

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Customers E2E requires a configured _test database');
}

(configured ? describe : describe.skip)('Admin customers E2E', () => {
  let app: INestApplication;
  let db: DataSource;
  let customer: User;
  let secondCustomer: User;
  let admin: User;
  let viewAddressesAdmin: User;
  let noPermissionAdmin: User;
  let superAdmin: User;
  let zone: DeliveryZone;

  const tokenFor = (id: number) => new JwtService().sign({ sub: id }, {
    secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
    algorithm: 'HS256',
  });

  const grant = async (adminId: number, key: string) => {
    const permissions = db.getRepository(Permission);
    await permissions.createQueryBuilder().insert().values({ key }).orIgnore().execute();
    const permission = await permissions.findOneByOrFail({ key });
    await db.getRepository(UserPermission).save({ user_id: adminId, permission_id: permission.id });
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
    const uniquePhone = (prefix: string) => {
      const digits = randomUUID().replace(/[^0-9]/g, '').slice(0, 8).padEnd(8, '1');
      return `${prefix}${digits}`;
    };
    const suffix = randomUUID().replace(/[^0-9a-z]/gi, '').slice(0, 8);
    customer = await users.save({
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      first_name: `نور-${suffix}`,
      last_name: 'اختبار',
      phone: uniquePhone('+9639'),
      password_hash: 'customer-password-secret',
    });
    secondCustomer = await users.save({
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      first_name: 'عميل',
      last_name: 'آخر',
      phone: uniquePhone('+9638'),
      password_hash: 'second-password-secret',
    });
    admin = await users.save({ role: UserRole.ADMIN, status: UserStatus.ACTIVE, first_name: 'مدير', last_name: 'عرض', phone: uniquePhone('+9637'), password_hash: 'admin-secret' });
    viewAddressesAdmin = await users.save({ role: UserRole.ADMIN, status: UserStatus.ACTIVE, first_name: 'مدير', last_name: 'عناوين', phone: uniquePhone('+9637'), password_hash: 'address-admin-secret' });
    noPermissionAdmin = await users.save({ role: UserRole.ADMIN, status: UserStatus.ACTIVE, first_name: 'مدير', last_name: 'بلاصلاحية', phone: uniquePhone('+9637'), password_hash: 'none-admin-secret' });
    superAdmin = await users.save({ role: UserRole.SUPER_ADMIN, status: UserStatus.ACTIVE, first_name: 'مدير', last_name: 'عام', phone: uniquePhone('+9637'), password_hash: 'super-secret' });

    await grant(admin.id, 'customers.view');
    await grant(viewAddressesAdmin.id, 'customers.view');

    zone = await createTestDeliveryZone(db, {
      name: `customers-e2e-${suffix}`,
      fee: '500.00',
      isActive: true,
    });
    await createTestAddress(db, {
      user_id: customer.id,
      zone,
      street: 'شارع الاختبار',
      access_details: 'قريب من المدرسة',
      phone: customer.phone,
      is_default: true,
    });
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      await db.getRepository(Address).delete({ user_id: customer?.id });
      for (const user of [customer, secondCustomer, admin, viewAddressesAdmin, noPermissionAdmin, superAdmin]) {
        if (user?.id) {
          await db.getRepository(UserPermission).delete({ user_id: user.id });
          await db.getRepository(User).delete(user.id);
        }
      }
      if (zone?.id) await db.getRepository(DeliveryZone).delete(zone.id);
    }
    await app?.close();
  });

  it('returns 401 unauthenticated and 403 without customers.view', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/customers').expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/customers')
      .auth(tokenFor(noPermissionAdmin.id), { type: 'bearer' }).expect(403);
  });

  it('lists customer-role users with q search and pagination and no password hash', async () => {
    const qResponse = await request(app.getHttpServer())
      .get('/api/v1/admin/customers')
      .query({ q: customer.first_name, page: 1, limit: 20 })
      .auth(tokenFor(admin.id), { type: 'bearer' }).expect(200);

    expect(qResponse.body.data.every((row: { role: string }) => row.role === 'customer')).toBe(true);
    expect(qResponse.body.data.some((row: { id: string }) => row.id === String(customer.id))).toBe(true);
    expect(qResponse.body.data.every((row: { id: unknown }) => typeof row.id === 'string')).toBe(true);
    expect(qResponse.body.meta).toEqual(expect.objectContaining({ page: 1, limit: 20, total: 1, total_pages: 1 }));
    expect(JSON.stringify(qResponse.body)).not.toContain('password_hash');

    const pageResponse = await request(app.getHttpServer())
      .get('/api/v1/admin/customers')
      .query({ page: 2, limit: 1 })
      .auth(tokenFor(admin.id), { type: 'bearer' }).expect(200);
    expect(pageResponse.body.meta.limit).toBe(1);
    expect(pageResponse.body.meta.page).toBe(2);
  });

  it('returns 404 for an admin customerId and for unknown ids', async () => {
    await request(app.getHttpServer()).get(`/api/v1/admin/customers/${admin.id}`)
      .auth(tokenFor(admin.id), { type: 'bearer' }).expect(404);
    await request(app.getHttpServer()).get('/api/v1/admin/customers/2147483647')
      .auth(tokenFor(admin.id), { type: 'bearer' }).expect(404);
  });

  it('includes addresses for every admin with customers.view and for super_admin', async () => {
    const asAdmin = await request(app.getHttpServer())
      .get(`/api/v1/admin/customers/${customer.id}`)
      .auth(tokenFor(admin.id), { type: 'bearer' }).expect(200);
    expect(typeof asAdmin.body.id).toBe('string');
    expect(asAdmin.body.addresses).toHaveLength(1);

    const asViewAdmin = await request(app.getHttpServer())
      .get(`/api/v1/admin/customers/${customer.id}`)
      .auth(tokenFor(viewAddressesAdmin.id), { type: 'bearer' }).expect(200);
    expect(asViewAdmin.body.addresses).toHaveLength(1);

    const asSuperAdmin = await request(app.getHttpServer())
      .get(`/api/v1/admin/customers/${customer.id}`)
      .auth(tokenFor(superAdmin.id), { type: 'bearer' }).expect(200);
    expect(asSuperAdmin.body.addresses).toHaveLength(1);
    expect(JSON.stringify(asSuperAdmin.body)).not.toContain('password_hash');
  });
});
