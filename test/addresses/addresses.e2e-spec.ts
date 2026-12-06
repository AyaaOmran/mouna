import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, IsNull } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../project/src/app.module.js';
import { createDataSourceOptions } from '../../project/src/database/database.config.js';
import { createValidationPipe } from '../../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../../project/src/common/filters/http-exception.filter.js';
import { Address } from '../../project/src/modules/identity/entities/address.entity.js';
import { User, UserRole, UserStatus } from '../../project/src/modules/identity/entities/user.entity.js';
import { City } from '../../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from '../helpers/address.fixture.js';
import { createTestCity, createTestDeliveryZone } from '../helpers/delivery-zone.fixture.js';

vi.mock('../../project/src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Address E2E does not use auth throttling'); }
  },
}));

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Addresses E2E requires a configured _test database');
}

(configured ? describe : describe.skip)('Addresses E2E', () => {
  let app: INestApplication;
  let db: DataSource;
  let customer: User;
  let anotherCustomer: User;
  let zone: DeliveryZone;
  let zoneCity: City;
  const api = () => request(app.getHttpServer());
  const tokenFor = (id: number) => new JwtService().sign({ sub: id }, {
    secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
    algorithm: 'HS256',
  });

  const addressInput = (street: string, isDefault = false) => ({
    delivery_zone_id: zone.id,
    city_id: zone.cityId,
    street,
    phone: '+963900000000',
    is_default: isDefault,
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

    zone = await createTestDeliveryZone(db, {
      name: `e2e-addresses-${randomUUID()}`,
      fee: '500.00',
      isActive: true,
    });
    zoneCity = await db.getRepository(City).findOneByOrFail({ id: zone.cityId });
    customer = await db.getRepository(User).save({
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      first_name: 'اختبار',
      last_name: 'عنوان',
      phone: `+9639${randomUUID().replace(/[^0-9]/g, '').padEnd(8, '1').slice(0, 8)}`,
      password_hash: 'fixture',
    });
    anotherCustomer = await db.getRepository(User).save({
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      first_name: 'عميل',
      last_name: 'آخر',
      phone: `+9639${randomUUID().replace(/[^0-9]/g, '').padEnd(8, '2').slice(0, 8)}`,
      password_hash: 'fixture',
    });
  });

  beforeEach(async () => {
    await db.getRepository(Address).delete({ user_id: customer.id });
    await db.getRepository(Address).delete({ user_id: anotherCustomer.id });
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      await db.getRepository(Address).delete({ user_id: customer?.id });
      await db.getRepository(Address).delete({ user_id: anotherCustomer?.id });
      if (customer?.id) await db.getRepository(User).delete(customer.id);
      if (anotherCustomer?.id) await db.getRepository(User).delete(anotherCustomer.id);
      if (zone?.id) await db.getRepository(DeliveryZone).delete(zone.id);
    }
    await app?.close();
  });

  it('creates five addresses and rejects a sixth', async () => {
    const token = tokenFor(customer.id);
    for (let index = 1; index <= 5; index += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/me/addresses')
        .auth(token, { type: 'bearer' })
        .send(addressInput(`عنوان ${index}`, index === 1))
        .expect(201);
    }

    const sixth = await request(app.getHttpServer())
      .post('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' })
      .send(addressInput('العنوان السادس'))
      .expect(409);

    expect(sixth.body.error.code).toBe('ADDRESS_LIMIT_REACHED');
    expect(sixth.body.error.message).toBe('وصلت إلى الحد الأقصى وهو 5 عناوين نشطة.');
  });

  it('soft-deleted rows do not count toward the limit', async () => {
    const token = tokenFor(customer.id);
    for (let index = 1; index <= 5; index += 1) {
      await request(app.getHttpServer()).post('/api/v1/me/addresses')
        .auth(token, { type: 'bearer' }).send(addressInput(`عنوان ${index}`)).expect(201);
    }
    const first = (await request(app.getHttpServer()).get('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' }).expect(200)).body[0];
    expect(typeof first.id).toBe('string');
    expect(typeof first.delivery_zone_id).toBe('string');
    expect(first.delivery_zone_id).toBe(String(zone.id));
    expect(typeof first.delivery_zone.id).toBe('string');
    expect(first.delivery_zone.id).toBe(String(zone.id));

    await request(app.getHttpServer()).delete(`/api/v1/me/addresses/${first.id}`)
      .auth(token, { type: 'bearer' }).expect(204);

    await request(app.getHttpServer()).post('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' }).send(addressInput('عنوان بديل')).expect(201);
  });

  it('returns 404 for another customer address', async () => {
    const owned = await request(app.getHttpServer()).post('/api/v1/me/addresses')
      .auth(tokenFor(anotherCustomer.id), { type: 'bearer' })
      .send(addressInput('عنوان عميل آخر'))
      .expect(201);

    await request(app.getHttpServer()).get(`/api/v1/me/addresses/${owned.body.id}`)
      .auth(tokenFor(customer.id), { type: 'bearer' })
      .expect(404);
  });

  it('switches the default and keeps only one active default', async () => {
    const token = tokenFor(customer.id);
    const first = await request(app.getHttpServer()).post('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' }).send(addressInput('افتراضي أول', true)).expect(201);
    const second = await request(app.getHttpServer()).post('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' }).send(addressInput('افتراضي ثان', true)).expect(201);

    expect(second.body.is_default).toBe(true);
    expect(typeof first.body.id).toBe('string');
    expect(typeof first.body.delivery_zone_id).toBe('string');
    expect(first.body.delivery_zone_id).toBe(String(zone.id));
    expect(typeof first.body.delivery_zone.id).toBe('string');
    expect(first.body.delivery_zone.id).toBe(String(zone.id));
    expect(typeof second.body.id).toBe('string');
    expect(typeof second.body.delivery_zone_id).toBe('string');
    const rows = await db.getRepository(Address).find({
      where: { user_id: customer.id },
    });
    expect(rows.filter((row) => row.deleted_at === null && row.is_default)).toHaveLength(1);
    expect(rows.find((row) => String(row.id) === first.body.id)?.is_default).toBe(false);
    const fetched = await request(app.getHttpServer()).get(`/api/v1/me/addresses/${second.body.id}`)
      .auth(token, { type: 'bearer' }).expect(200);
    expect(fetched.body.id).toBe(second.body.id);
    expect(typeof fetched.body.id).toBe('string');
    expect(typeof fetched.body.delivery_zone_id).toBe('string');
    expect(fetched.body.delivery_zone.id).toBe(String(zone.id));
  });

  it('serializes concurrent creates so active rows never exceed five', async () => {
    const token = tokenFor(customer.id);
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        api()
          .post('/api/v1/me/addresses')
          .set('Authorization', `Bearer ${token}`)
          .send(addressInput(`متزامن ${index + 1}`)),
      ),
    );

    expect(responses.filter((response) => response.status === 201)).toHaveLength(5);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(3);
    const activeCount = await db.getRepository(Address).count({
      where: { user_id: customer.id, deleted_at: IsNull() },
    });
    expect(activeCount).toBe(5);
  });

  it('accepts matching city_id and zone and returns the derived city name', async () => {
    const token = tokenFor(customer.id);
    const created = await api()
      .post('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' })
      .send(addressInput('شارع المطابقة'))
      .expect(201);

    expect(created.body.city_id).toBe(String(zone.cityId));
    expect(created.body.city).toBe(zoneCity.name);
    expect(created.body.delivery_zone_id).toBe(String(zone.id));
  });

  it('rejects a free-text city field on create', async () => {
    await api()
      .post('/api/v1/me/addresses')
      .auth(tokenFor(customer.id), { type: 'bearer' })
      .send({ ...addressInput('مع نص مدينة'), city: 'دمشق' })
      .expect(422);
  });

  it('rejects a zone that belongs to another city', async () => {
    const otherCity = await createTestCity(db, `e2e-other-city-${randomUUID()}`);
    const otherZone = await createTestDeliveryZone(db, {
      name: `e2e-other-zone-${randomUUID()}`,
      fee: '300.00',
      isActive: true,
      cityId: otherCity.id,
    });
    try {
      const response = await api()
        .post('/api/v1/me/addresses')
        .auth(tokenFor(customer.id), { type: 'bearer' })
        .send({
          ...addressInput('تعارض مدينة'),
          delivery_zone_id: otherZone.id,
        })
        .expect(422);

      expect(response.body.error.code).toBe('ZONE_CITY_MISMATCH');
    } finally {
      await db.getRepository(DeliveryZone).delete(otherZone.id);
      await db.getRepository(City).delete(otherCity.id);
    }
  });

  it('rejects create when city_id is missing', async () => {
    await api()
      .post('/api/v1/me/addresses')
      .auth(tokenFor(customer.id), { type: 'bearer' })
      .send({
        delivery_zone_id: zone.id,
        street: 'بدون مدينة',
        phone: '+963900000000',
        is_default: false,
      })
      .expect(422);
  });

  it('rejects unknown or inactive cities', async () => {
    const inactiveCity = await db.getRepository(City).save(
      db.getRepository(City).create({ name: `inactive-${randomUUID()}`, isActive: false }),
    );
    try {
      const inactive = await api()
        .post('/api/v1/me/addresses')
        .auth(tokenFor(customer.id), { type: 'bearer' })
        .send({ ...addressInput('مدينة غير نشطة'), city_id: inactiveCity.id })
        .expect(422);
      expect(inactive.body.error.code).toBe('CITY_NOT_FOUND');

      const unknown = await api()
        .post('/api/v1/me/addresses')
        .auth(tokenFor(customer.id), { type: 'bearer' })
        .send({ ...addressInput('مدينة مجهولة'), city_id: 9_999_999 })
        .expect(422);
      expect(unknown.body.error.code).toBe('CITY_NOT_FOUND');
    } finally {
      await db.getRepository(City).delete(inactiveCity.id);
    }
  });

  it('updates when city_id and delivery zone stay in sync', async () => {
    const token = tokenFor(customer.id);
    const created = await api()
      .post('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' })
      .send(addressInput('قبل التحديث'))
      .expect(201);
    const secondZone = await createTestDeliveryZone(db, {
      name: `e2e-second-zone-${randomUUID()}`,
      fee: '400.00',
      isActive: true,
      cityId: zone.cityId,
    });
    try {
      const updated = await api()
        .put(`/api/v1/me/addresses/${created.body.id}`)
        .auth(token, { type: 'bearer' })
        .send({
          delivery_zone_id: secondZone.id,
          city_id: zone.cityId,
          street: 'بعد التحديث',
          phone: '+963900000000',
        })
        .expect(200);

      expect(updated.body.delivery_zone_id).toBe(String(secondZone.id));
      expect(updated.body.city_id).toBe(String(zone.cityId));
      expect(updated.body.city).toBe(zoneCity.name);
    } finally {
      await db.getRepository(Address).delete({ user_id: customer.id });
      await db.getRepository(DeliveryZone).delete(secondZone.id);
    }
  });

  it('rejects update when the zone moves to another city without matching city_id', async () => {
    const token = tokenFor(customer.id);
    const created = await api()
      .post('/api/v1/me/addresses')
      .auth(token, { type: 'bearer' })
      .send(addressInput('عنوان للتحديث'))
      .expect(201);
    const otherCity = await createTestCity(db, `e2e-update-mismatch-${randomUUID()}`);
    const otherZone = await createTestDeliveryZone(db, {
      name: `e2e-update-zone-${randomUUID()}`,
      fee: '350.00',
      isActive: true,
      cityId: otherCity.id,
    });
    try {
      const response = await api()
        .put(`/api/v1/me/addresses/${created.body.id}`)
        .auth(token, { type: 'bearer' })
        .send({
          delivery_zone_id: otherZone.id,
          city_id: zone.cityId,
          street: 'تحديث خاطئ',
          phone: '+963900000000',
        })
        .expect(422);

      expect(response.body.error.code).toBe('ZONE_CITY_MISMATCH');
    } finally {
      await db.getRepository(DeliveryZone).delete(otherZone.id);
      await db.getRepository(City).delete(otherCity.id);
    }
  });

  it('returns backfilled city text and updates the derived name from city_id', async () => {
    const token = tokenFor(customer.id);
    const backfilled = await createTestAddress(db, {
      user_id: customer.id,
      zone,
      city: 'نص مدينة قديم',
      street: 'عنوان قديم',
      phone: customer.phone,
      is_default: true,
    });

    const fetched = await api()
      .get(`/api/v1/me/addresses/${String(backfilled.id)}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(fetched.body.city_id).toBe(String(zone.cityId));
    expect(fetched.body.city).toBe('نص مدينة قديم');

    const otherCity = await createTestCity(db, `e2e-migrate-city-${randomUUID()}`);
    const migratedZone = await createTestDeliveryZone(db, {
      name: `e2e-migrate-zone-${randomUUID()}`,
      fee: '250.00',
      isActive: true,
      cityId: otherCity.id,
    });
    try {
      const updated = await api()
        .put(`/api/v1/me/addresses/${String(backfilled.id)}`)
        .auth(token, { type: 'bearer' })
        .send({
          delivery_zone_id: migratedZone.id,
          city_id: otherCity.id,
          street: 'عنوان محدّث',
          phone: customer.phone,
        })
        .expect(200);

      expect(updated.body.city_id).toBe(String(otherCity.id));
      expect(updated.body.city).toBe(otherCity.name);
    } finally {
      await db.getRepository(Address).delete({ user_id: customer.id });
      await db.getRepository(DeliveryZone).delete(migratedZone.id);
      await db.getRepository(City).delete(otherCity.id);
    }
  });
});
