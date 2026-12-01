import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { applyReferenceSeed } from '../src/database/seeds/reference-data.js';
import { DeliveryZone } from '../src/modules/delivery/entities/delivery-zone.entity.js';
import { PaymentMethod } from '../src/modules/payments/entities/payment-method.entity.js';

const testEnvironmentConfigured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

const describeDatabase = testEnvironmentConfigured ? describe : describe.skip;

function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new HttpExceptionFilter());
}

describeDatabase('Checkout reference data (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    dataSource = app.get(DataSource);
    await dataSource.query(
      'TRUNCATE delivery_zones, shipping_countries, payment_methods RESTART IDENTITY CASCADE',
    );
    await applyReferenceSeed(dataSource.manager);

    const zonesRepo = dataSource.getRepository(DeliveryZone);
    await zonesRepo.save(
      zonesRepo.create({
        name: 'منطقة غير مفعّلة',
        fee: '99.00',
        isActive: false,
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

  it('GET /api/v1/delivery-zones returns active zones only', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/delivery-zones')
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    for (const zone of res.body) {
      expect(zone).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          fee: expect.any(Number),
          is_active: true,
        }),
      );
      expect(zone).not.toHaveProperty('isActive');
      expect(zone).not.toHaveProperty('createdAt');
    }
    expect(
      res.body.some((z: { name: string }) => z.name === 'منطقة غير مفعّلة'),
    ).toBe(false);

    const ids = res.body.map((z: { id: string }) => Number(z.id));
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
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
    await request(app.getHttpServer()).get('/api/v1/delivery-zones').expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/shipping-countries')
      .expect(200);
    await request(app.getHttpServer()).get('/api/v1/payment-methods').expect(200);
  });
});