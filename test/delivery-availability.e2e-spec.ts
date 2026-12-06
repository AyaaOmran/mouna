import {
  INestApplication,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { ValidationError } from 'class-validator';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';

import { AppModule } from '../project/src/app.module.js';
import { HttpExceptionFilter } from '../project/src/common/filters/http-exception.filter.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { applyReferenceSeed } from '../project/src/database/seeds/reference-data.js';

const testEnvironmentConfigured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

const describeDatabase = testEnvironmentConfigured ? describe : describe.skip;

const SEEDED_PERIOD_NAMES = [
  'الفترة الصباحية',
  'فترة الظهيرة',
  'الفترة المسائية',
  'الفترة الليلية',
] as const;

function formatValidationErrors(
  errors: ValidationError[],
  parent = '',
): { field: string; code: string; message: string }[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const ownErrors = Object.entries(error.constraints ?? {}).map(
      ([constraint, message]) => ({
        field,
        code: constraint.toUpperCase(),
        message,
      }),
    );
    return [
      ...ownErrors,
      ...formatValidationErrors(error.children ?? [], field),
    ];
  });
}

function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: (errors) =>
        new UnprocessableEntityException({
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: formatValidationErrors(errors),
        }),
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
}

function addCalendarDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(year!, month! - 1, day!));
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function productIdsArray(count: number): string[] {
  return Array.from({ length: count }, (_, index) => String(index + 1));
}

describeDatabase('Delivery availability (e2e)', () => {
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
    await applyReferenceSeed(dataSource.manager);

    const periodCount = await dataSource.query(
      'SELECT COUNT(*)::int AS count FROM delivery_periods',
    );
    const settingCount = await dataSource.query(
      'SELECT COUNT(*)::int AS count FROM delivery_settings WHERE id = 1',
    );
    expect(periodCount[0]?.count).toBeGreaterThanOrEqual(4);
    expect(settingCount[0]?.count).toBe(1);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/v1/delivery/availability returns 200 without Authorization', async () => {
    await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .expect(200);
  });

  it('returns min_date, dates, and nullable earliest', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({ date_from: '2030-06-01', date_to: '2030-06-01' })
      .expect(200);

    expect(res.body).toEqual(
      expect.objectContaining({
        min_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        dates: expect.any(Array),
      }),
    );
    if (res.body.earliest !== null) {
      expect(res.body.earliest).toEqual(
        expect.objectContaining({
          date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          delivery_period: expect.objectContaining({
            id: expect.any(String),
            start_time: expect.stringMatching(/^\d{2}:\d{2}$/),
            end_time: expect.stringMatching(/^\d{2}:\d{2}$/),
          }),
        }),
      );
    }
  });

  it('returns seeded periods with HH:mm times ordered by id on a future date', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({ date_from: '2030-06-01', date_to: '2030-06-01' })
      .expect(200);

    expect(res.body.dates).toHaveLength(1);
    const { periods } = res.body.dates[0];
    expect(periods).toHaveLength(4);
    expect(periods.map((p: { name: string }) => p.name)).toEqual([
      ...SEEDED_PERIOD_NAMES,
    ]);

    for (const period of periods) {
      expect(period).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          start_time: expect.stringMatching(/^\d{2}:\d{2}$/),
          end_time: expect.stringMatching(/^\d{2}:\d{2}$/),
        }),
      );
      expect(period.start_time).not.toMatch(/:\d{2}:\d{2}$/);
    }

    const ids = periods.map((p: { id: string }) => Number(p.id));
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(periods[0].start_time).toBe('10:00');
    expect(periods[3].start_time).toBe('19:00');
  });

  it('raises min_date using lead_time_days from a persisted catalog product', async () => {
    const categoryRepo = dataSource.getRepository(Category);
    const grandmaRepo = dataSource.getRepository(Grandma);
    const productRepo = dataSource.getRepository(Product);
    const category = await categoryRepo.save({
      name: `e2e-delivery-avail-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: false,
    });
    const grandma = await grandmaRepo.save({ name: 'جدة اختبار التوفر', status: 'active' });
    const product = await productRepo.save({
      name: 'منتج وقت تجهيز',
      grandma_id: grandma.id,
      category_id: category.id,
      price: '10.00',
      sale_unit: 'قطعة',
      status: 'active',
      fulfillment_type: 'made_to_order',
      lead_time_days: 5,
      stock: null,
      allow_scheduling: true,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });

    try {
      const withoutProduct = await request(app!.getHttpServer())
        .get('/api/v1/delivery/availability')
        .query({ date_from: '2030-06-02', date_to: '2030-06-02' })
        .expect(200);

      const withProduct = await request(app!.getHttpServer())
        .get('/api/v1/delivery/availability')
        .query({
          date_from: '2030-06-02',
          date_to: '2030-06-02',
          product_ids: [String(product.id)],
        })
        .expect(200);

      expect(withProduct.body.min_date).toBe(
        addCalendarDays(withoutProduct.body.min_date, 5),
      );
    } finally {
      await productRepo.delete(product.id);
      await grandmaRepo.delete(grandma.id);
      await categoryRepo.delete(category.id);
    }
  });

  it('returns 422 for an invalid date format', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({ date_from: 'not-a-date' })
      .expect(422);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 for non-numeric product_ids', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({ product_ids: 'abc' })
      .expect(422);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 when more than fifty product_ids are supplied', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({ product_ids: productIdsArray(51) })
      .expect(422);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 when date_to is before date_from', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({ date_from: '2030-06-20', date_to: '2030-06-10' })
      .expect(422);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 when the inclusive window exceeds sixty days', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({ date_from: '2030-01-01', date_to: '2030-03-02' })
      .expect(422);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('clamps listing when date_from is earlier than min_date', async () => {
    const baseline = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .expect(200);

    const minDate: string = baseline.body.min_date;
    const clamped = await request(app!.getHttpServer())
      .get('/api/v1/delivery/availability')
      .query({
        date_from: addCalendarDays(minDate, -5),
        date_to: addCalendarDays(minDate, 13),
      })
      .expect(200);

    expect(clamped.body.dates).toHaveLength(14);
    expect(clamped.body.dates[0].date).toBe(minDate);
    expect(clamped.body.dates.every((d: { date: string }) => d.date >= minDate)).toBe(
      true,
    );
  });
});