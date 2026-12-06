import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';

import { AppModule } from '../project/src/app.module.js';
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../project/src/common/filters/http-exception.filter.js';
import { applyReferenceSeed } from '../project/src/database/seeds/reference-data.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { ShippingCity } from '../project/src/modules/delivery/entities/shipping-city.entity.js';
import { ShippingCountry } from '../project/src/modules/delivery/entities/shipping-country.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';

const EXPECTED_CITY_NAMES = [
  'دمشق',
  'ريف دمشق',
  'حلب',
  'حمص',
  'حماة',
  'اللاذقية',
  'طرطوس',
] as const;

const ALEPPO_ZONE_NAMES = [
  'حلب - وسط المدينة (الجميلية، العزيزية، السليمانية، الفرقان)',
  'حلب - المناطق الشمالية والشرقية (الشهباء، حلب الجديدة، الأعظمية، الأشرفية)',
  'حلب - المناطق الجنوبية والغربية (صلاح الدين، الحمدانية، المشهد، الميدان)',
  'ريف حلب القريب (الباب، الأتارب، السفيرة)',
] as const;

const LEBANON_SHIPPING_CITIES = [
  'بيروت',
  'طرابلس',
  'صيدا',
  'صور',
  'جونية',
  'جبيل',
  'زحلة',
  'بعلبك',
  'النبطية',
  'عاليه',
] as const;

const JORDAN_SHIPPING_CITIES = [
  'عمّان',
  'إربد',
  'الزرقاء',
  'العقبة',
  'السلط',
  'مادبا',
  'الكرك',
  'جرش',
  'المفرق',
  'عجلون',
] as const;

const testEnvironmentConfigured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

const describeDatabase = testEnvironmentConfigured ? describe : describe.skip;

function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
}

describeDatabase('Checkout reference data (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let dataSource: DataSource;
  let aleppoId: number;
  let lebanonId: number;
  let jordanId: number;
  let inactiveCountryId: number;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    dataSource = app.get(DataSource);
    await dataSource.query(
      'TRUNCATE delivery_zones, cities, shipping_cities, shipping_countries, payment_methods RESTART IDENTITY CASCADE',
    );
    await applyReferenceSeed(dataSource.manager);

    const damascus = await dataSource.getRepository(City).findOneByOrFail({
      name: 'دمشق',
    });
    const aleppo = await dataSource.getRepository(City).findOneByOrFail({
      name: 'حلب',
    });
    aleppoId = aleppo.id;

    const lebanon = await dataSource
      .getRepository(ShippingCountry)
      .findOneByOrFail({ name: 'لبنان' });
    const jordan = await dataSource
      .getRepository(ShippingCountry)
      .findOneByOrFail({ name: 'الأردن' });
    lebanonId = lebanon.id;
    jordanId = jordan.id;

    const citiesRepo = dataSource.getRepository(City);
    await citiesRepo.save(
      citiesRepo.create({
        name: 'مدينة غير مفعّلة',
        isActive: false,
      }),
    );

    const zonesRepo = dataSource.getRepository(DeliveryZone);
    await zonesRepo.save(
      zonesRepo.create({
        name: 'منطقة غير مفعّلة',
        fee: '99.00',
        isActive: false,
        cityId: damascus.id,
      }),
    );

    const shippingCitiesRepo = dataSource.getRepository(ShippingCity);
    await shippingCitiesRepo.save(
      shippingCitiesRepo.create({
        name: 'مدينة شحن غير مفعّلة',
        isActive: false,
        shippingCountryId: lebanon.id,
      }),
    );

    const countriesRepo = dataSource.getRepository(ShippingCountry);
    const inactiveCountry = await countriesRepo.save(
      countriesRepo.create({
        name: 'بلد شحن غير مفعّل',
        fee: '100.00',
        isActive: false,
      }),
    );
    inactiveCountryId = inactiveCountry.id;
    await shippingCitiesRepo.save(
      shippingCitiesRepo.create({
        name: 'مدينة تحت بلد غير مفعّل',
        isActive: true,
        shippingCountryId: inactiveCountry.id,
      }),
    );

    const paymentMethodsRepo = dataSource.getRepository(PaymentMethod);
    await paymentMethodsRepo.save(
      paymentMethodsRepo.create({
        name: 'طريقة غير مفعّلة',
        type: 'electronic',
        isActive: false,
      }),
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/v1/cities returns the seven seeded cities in id order', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/cities')
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    const seeded = (res.body as Array<{ id: string; name: string }>).filter(
      (city) => (EXPECTED_CITY_NAMES as readonly string[]).includes(city.name),
    );
    expect(seeded).toHaveLength(7);
    expect(seeded.map((city) => city.name)).toEqual([...EXPECTED_CITY_NAMES]);
    for (const city of seeded) {
      expect(city).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
        }),
      );
      expect(city).not.toHaveProperty('is_active');
      expect(city).not.toHaveProperty('isActive');
    }
    const ids = seeded.map((city) => Number(city.id));
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(
      res.body.some((city: { name: string }) => city.name === 'مدينة غير مفعّلة'),
    ).toBe(false);
  });

  it('GET /api/v1/delivery-zones returns all active seeded zones with city_id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/delivery-zones')
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(21);
    for (const zone of res.body) {
      expect(zone).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          fee: expect.any(Number),
          is_active: true,
          city_id: expect.any(String),
        }),
      );
      expect(zone).not.toHaveProperty('isActive');
      expect(zone).not.toHaveProperty('createdAt');
      expect(Number(zone.city_id)).toBeGreaterThan(0);
    }
    expect(
      res.body.some((z: { name: string }) => z.name === 'منطقة غير مفعّلة'),
    ).toBe(false);

    const ids = res.body.map((z: { id: string }) => Number(z.id));
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('GET /api/v1/delivery-zones?city_id= filters to Aleppo zones only', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/delivery-zones')
      .query({ city_id: aleppoId })
      .expect(200);

    expect(res.body).toHaveLength(4);
    const names = res.body.map((zone: { name: string }) => zone.name).sort();
    expect(names).toEqual([...ALEPPO_ZONE_NAMES].sort());
    for (const zone of res.body) {
      expect(zone.city_id).toBe(String(aleppoId));
      expect(zone.name.startsWith('دمشق')).toBe(false);
      expect(zone.name.startsWith('ريف دمشق')).toBe(false);
    }
  });

  it('rejects invalid city_id with VALIDATION_ERROR', async () => {
    for (const cityId of ['abc', '0', '-1']) {
      const res = await request(app.getHttpServer())
        .get('/api/v1/delivery-zones')
        .query({ city_id: cityId })
        .expect(422);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('returns an empty list for an unknown city_id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/delivery-zones')
      .query({ city_id: 999_999 })
      .expect(200);

    expect(res.body).toEqual([]);
  });

  it('GET /api/v1/shipping-countries returns active countries only', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/shipping-countries')
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
    expect(res.body[0].fee).toBe(2250);
    expect(res.body[1].fee).toBe(3000);
    for (const country of res.body) {
      expect(country.is_active).toBe(true);
    }
  });

  it('GET /api/v1/shipping-countries/:id/cities returns Lebanon cities only', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/shipping-countries/${lebanonId}/cities`)
      .expect(200);

    expect(res.body).toHaveLength(10);
    expect(res.body.map((city: { name: string }) => city.name)).toEqual([
      ...LEBANON_SHIPPING_CITIES,
    ]);
    for (const city of res.body) {
      expect(city).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          shipping_country_id: String(lebanonId),
        }),
      );
      expect(city).not.toHaveProperty('is_active');
      expect(city).not.toHaveProperty('isActive');
      expect(
        (JORDAN_SHIPPING_CITIES as readonly string[]).includes(city.name),
      ).toBe(false);
    }
    expect(
      res.body.some(
        (city: { name: string }) => city.name === 'مدينة شحن غير مفعّلة',
      ),
    ).toBe(false);
    const ids = res.body.map((city: { id: string }) => Number(city.id));
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('GET /api/v1/shipping-countries/:id/cities returns Jordan cities only', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/shipping-countries/${jordanId}/cities`)
      .expect(200);

    expect(res.body).toHaveLength(10);
    expect(res.body.map((city: { name: string }) => city.name)).toEqual([
      ...JORDAN_SHIPPING_CITIES,
    ]);
    for (const city of res.body) {
      expect(city.shipping_country_id).toBe(String(jordanId));
      expect(
        (LEBANON_SHIPPING_CITIES as readonly string[]).includes(city.name),
      ).toBe(false);
    }
  });

  it('returns 404 SHIPPING_COUNTRY_NOT_FOUND for inactive or unknown countries', async () => {
    for (const countryId of [inactiveCountryId, 999_999]) {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/shipping-countries/${countryId}/cities`)
        .expect(404);

      expect(res.body.error.code).toBe('SHIPPING_COUNTRY_NOT_FOUND');
    }
  });

  it('rejects invalid shipping country id with VALIDATION_ERROR', async () => {
    for (const countryId of ['abc', '0', '-1']) {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/shipping-countries/${countryId}/cities`)
        .expect(422);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('GET /api/v1/payment-methods returns active methods with approved types', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/payment-methods')
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(2);
    expect(res.body.map((m: { type: string }) => m.type).sort()).toEqual([
      'cash_on_delivery',
      'electronic',
    ]);
    expect(
      res.body.some((m: { name: string }) => m.name === 'طريقة غير مفعّلة'),
    ).toBe(false);
  });

  it('does not require Authorization header', async () => {
    await request(app.getHttpServer()).get('/api/v1/cities').expect(200);
    await request(app.getHttpServer()).get('/api/v1/delivery-zones').expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/shipping-countries')
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/shipping-countries/${lebanonId}/cities`)
      .expect(200);
    await request(app.getHttpServer()).get('/api/v1/payment-methods').expect(200);
  });
});
