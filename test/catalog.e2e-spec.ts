import { UnprocessableEntityException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { CatalogModule } from '../project/src/modules/catalog/catalog.module.js';
import { CategoryService } from '../project/src/modules/catalog/category.service.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { SeasonService } from '../project/src/modules/catalog/season.service.js';
import { seedCategories } from '../project/src/modules/catalog/seed-categories.js';
import { AdminCategoriesController, CategoryActivityWriter } from '../project/src/modules/catalog/admin-categories.controller.js';
import { AdminSeasonsController, SeasonActivityWriter } from '../project/src/modules/catalog/admin-seasons.controller.js';
import { SeasonsController, StoreDate } from '../project/src/modules/catalog/seasons.controller.js';
import { HttpExceptionFilter } from '../project/src/common/filters/http-exception.filter.js';

const databaseConfigured = process.env.NODE_ENV === 'test'
  && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST)
  && Boolean(process.env.DB_USERNAME)
  && process.env.DB_PASSWORD !== undefined;
const describeDatabase = databaseConfigured ? describe : describe.skip;

describeDatabase('Categories and seasons with PostgreSQL', () => {
  let app: INestApplication;
  let preparedApp: INestApplication;
  let dataSource: DataSource;
  let categories: CategoryService;
  let seasons: SeasonService;
  const categoryIds: number[] = [];
  const seasonIds: number[] = [];
  const suffix = `${Date.now()}-${process.pid}`;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot({ ...createDataSourceOptions(), entities: [Category, Season] }), CatalogModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: () => new UnprocessableEntityException(),
    }));
    await app.init();
    dataSource = app.get(DataSource);
    categories = app.get(CategoryService);
    seasons = app.get(SeasonService);

    const preparedModule = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot({ ...createDataSourceOptions(), entities: [Category, Season] }), CatalogModule],
      controllers: [AdminCategoriesController, AdminSeasonsController, SeasonsController],
      providers: [
        { provide: CategoryActivityWriter, useValue: { record: async (_manager: unknown, _request: unknown, category: Category) => { categoryIds.push(category.id); } } },
        { provide: SeasonActivityWriter, useValue: { record: async (_manager: unknown, _request: unknown, season: Season) => { seasonIds.push(season.id); } } },
        { provide: StoreDate, useValue: { today: () => '1873-06-01' } },
      ],
    }).overrideProvider(StoreDate).useValue({ today: () => '1873-06-01' }).compile();
    preparedApp = preparedModule.createNestApplication();
    preparedApp.setGlobalPrefix('api/v1');
    preparedApp.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: () => new UnprocessableEntityException(),
    }));
    preparedApp.useGlobalFilters(new HttpExceptionFilter());
    await preparedApp.init();
  });

  afterAll(async () => {
    if (preparedApp) await preparedApp.close();
    if (!dataSource?.isInitialized) return;
    if (categoryIds.length) await dataSource.getRepository(Category).delete({ id: In(categoryIds) });
    if (seasonIds.length) await dataSource.getRepository(Season).delete({ id: In(seasonIds) });
    await app.close();
  });

  it('returns active categories and excludes hidden categories and internal fields', async () => {
    const repository = dataSource.getRepository(Category);
    const active = await repository.save(repository.create({ name: `active-${suffix}`, status: 'active', allows_shipping: true }));
    categoryIds.push(active.id);
    const hidden = await repository.save(repository.create({ name: `hidden-${suffix}`, status: 'hidden', allows_shipping: false }));
    categoryIds.push(hidden.id);

    const response = await request(app.getHttpServer()).get('/api/v1/categories').expect(200);
    const visible = response.body as Array<Record<string, unknown>>;
    const item = visible.find((entry) => entry.id === String(active.id));
    expect(item).toMatchObject({ id: String(active.id), name: active.name, status: 'active' });
    expect(typeof item?.id).toBe('string');
    expect(item).not.toHaveProperty('allows_shipping');
    expect(visible.some((entry) => entry.id === String(hidden.id))).toBe(false);
  });

  it('returns a conflict for duplicate category names', async () => {
    const input = { name: `duplicate-${suffix}`, status: 'active' as const, allows_shipping: false };
    const created = await categories.create(input, async () => {});
    categoryIds.push(created.id);
    await expect(categories.create(input, async () => {})).rejects.toMatchObject({ status: 409 });
  });

  it('returns a conflict when an update duplicates a category name', async () => {
    const first = await categories.create({ name: `first-${suffix}`, status: 'active', allows_shipping: false }, async () => {});
    categoryIds.push(first.id);
    const second = await categories.create({ name: `second-${suffix}`, status: 'active', allows_shipping: false }, async () => {});
    categoryIds.push(second.id);
    await expect(categories.update(second.id, { name: first.name, status: 'active', allows_shipping: false }, async () => {})).rejects.toMatchObject({ status: 409 });
  });

  it('rolls back category writes when the transaction audit callback fails', async () => {
    const name = `rollback-${suffix}`;
    await expect(categories.create({ name, status: 'active', allows_shipping: false }, async () => {
      throw new Error('audit unavailable');
    })).rejects.toThrow('audit unavailable');
    expect(await dataSource.getRepository(Category).findOneBy({ name })).toBeNull();
  });

  it('returns not found when updating a missing category', async () => {
    await expect(categories.update(-1, { name: `missing-${suffix}`, status: 'active', allows_shipping: false }, async () => {}))
      .rejects.toMatchObject({ status: 404 });
  });

  it('seeds the three categories without overwriting existing values on retry', async () => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query(`CREATE TEMP TABLE categories (
        name text NOT NULL UNIQUE,
        status text NOT NULL,
        allows_shipping boolean NOT NULL,
        system_key varchar(32) UNIQUE,
        CONSTRAINT chk_cooked_category_no_shipping CHECK (system_key IS DISTINCT FROM 'cooked_food' OR allows_shipping = false)
      ) ON COMMIT DROP`);
      await seedCategories(runner.manager);
      await seedCategories(runner.manager);
      const rows = await runner.query('SELECT name, status, allows_shipping FROM categories ORDER BY name') as Array<{ name: string; status: string; allows_shipping: boolean }>;
      expect(rows).toHaveLength(3);
      expect(rows).toEqual(expect.arrayContaining([
        { name: 'طبخات', status: 'active', allows_shipping: false },
        { name: 'مونة', status: 'active', allows_shipping: true },
        { name: 'صناديق', status: 'active', allows_shipping: true },
      ]));
      expect(await runner.query("SELECT system_key FROM categories WHERE system_key = 'cooked_food'")).toEqual([{ system_key: 'cooked_food' }]);
      await runner.query('UPDATE categories SET status = $1, allows_shipping = $2 WHERE name = $3', ['hidden', false, 'مونة']);
      await seedCategories(runner.manager);
      const updated = await runner.query('SELECT status, allows_shipping FROM categories WHERE name = $1', ['مونة']) as Array<{ status: string; allows_shipping: boolean }>;
      expect(updated).toEqual([{ status: 'hidden', allows_shipping: false }]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('filters seasons by computed status and returns stable pagination metadata', async () => {
    const repository = dataSource.getRepository(Season);
    for (const name of ['first', 'second']) {
      const season = await repository.save(repository.create({ name: `${name}-${suffix}`, start_date: '1873-05-01', end_date: '1873-07-01' }));
      seasonIds.push(season.id);
    }
    const all = await seasons.list(1, 100, '1873-06-01', 'active');
    const ourSeasonIdStrings = new Set(seasonIds.map(String));
    expect(all.data.filter((season) => ourSeasonIdStrings.has(season.id as string)).map((season) => season.status)).toEqual(['active', 'active']);
    const outOfRange = await seasons.list(all.meta.total_pages + 1, 100, '1873-06-01', 'active');
    expect(outOfRange.data).toEqual([]);
    expect(outOfRange.meta.total).toBe(all.meta.total);
    expect(all.data.map((season) => season.id)).toEqual(
      all.data.map((season) => season.id).sort((a, b) => Number(a) - Number(b)),
    );
  });

  it('registers the public season route with the configured store date', async () => {
    const today = app.get(StoreDate).today();
    const repository = dataSource.getRepository(Season);
    const season = await repository.save(repository.create({ name: `today-${suffix}`, start_date: today, end_date: today }));
    seasonIds.push(season.id);
    const response = await request(app.getHttpServer()).get('/api/v1/seasons?status=active&limit=100').expect(200);
    const body = response.body as { data: Array<{ id: string; status: string }> };
    const row = body.data.find((item) => item.id === String(season.id));
    expect(row).toMatchObject({ status: 'active' });
    expect(typeof row?.id).toBe('string');
  });

  it('maps prepared category writes, updates and conflicts through HTTP', async () => {
    const input = { name: `http-${suffix}`, status: 'active', allows_shipping: true };
    const created = await request(preparedApp.getHttpServer()).post('/api/v1/admin/categories').send(input).expect(201);
    expect(created.body).toMatchObject(input);
    const id = (created.body as { id: string }).id;
    expect(typeof id).toBe('string');
    categoryIds.push(Number(id));
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/categories').send(input).expect(409);
    const updated = await request(preparedApp.getHttpServer()).put(`/api/v1/admin/categories/${id}`)
      .send({ ...input, status: 'hidden', allows_shipping: false }).expect(200);
    expect(updated.body).toMatchObject({ status: 'hidden', allows_shipping: false });
    const adminList = await request(preparedApp.getHttpServer()).get('/api/v1/admin/categories').expect(200);
    expect((adminList.body as Array<{ id: string }>).some((category) => category.id === id)).toBe(true);
    await request(preparedApp.getHttpServer()).put('/api/v1/admin/categories/2147483647').send(input).expect(404);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/categories')
      .send({ ...input, allows_shipping: 'false' }).expect(422);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/categories')
      .send({ ...input, name: 42 }).expect(422);
  });

  it('keeps the cooked-food identity across rename and blocks shipping at HTTP and database layers', async () => {
    const repository = dataSource.getRepository(Category);
    const cooked = await repository.findOneByOrFail({ system_key: 'cooked_food' });
    const originalName = cooked.name;
    const renamed = `cooked-renamed-${suffix}`;

    try {
      await request(preparedApp.getHttpServer()).put(`/api/v1/admin/categories/${cooked.id}`)
        .send({ name: renamed, status: cooked.status, allows_shipping: false }).expect(200);
      expect(await repository.findOneByOrFail({ id: cooked.id })).toMatchObject({
        id: cooked.id,
        name: renamed,
        system_key: 'cooked_food',
        allows_shipping: false,
      });

      await request(preparedApp.getHttpServer()).put(`/api/v1/admin/categories/${cooked.id}`)
        .send({ name: renamed, status: cooked.status, allows_shipping: true }).expect(422);
      await expect(dataSource.query('UPDATE categories SET allows_shipping = true WHERE id = $1', [cooked.id]))
        .rejects.toBeDefined();
      expect(await repository.findOneByOrFail({ id: cooked.id })).toMatchObject({
        name: renamed,
        system_key: 'cooked_food',
        allows_shipping: false,
      });

      await seedCategories(dataSource.manager);
      await seedCategories(dataSource.manager);
      const rows = await dataSource.query<Array<{ id: number; name: string }>>(
        `SELECT id, name FROM categories WHERE system_key = 'cooked_food'`,
      );
      expect(rows).toEqual([{ id: cooked.id, name: renamed }]);
    } finally {
      for (let index = categoryIds.length - 1; index >= 0; index--) {
        if (categoryIds[index] === cooked.id) categoryIds.splice(index, 1);
      }
      await repository.update(cooked.id, { name: originalName, allows_shipping: false });
    }
  });

  it('allows shipping edits on categories without the cooked-food identity', async () => {
    const input = { name: `shipping-edit-${suffix}`, status: 'active', allows_shipping: false };
    const created = await request(preparedApp.getHttpServer()).post('/api/v1/admin/categories').send(input).expect(201);
    const id = (created.body as { id: string }).id;
    expect(typeof id).toBe('string');
    categoryIds.push(Number(id));

    const updated = await request(preparedApp.getHttpServer()).put(`/api/v1/admin/categories/${id}`)
      .send({ ...input, allows_shipping: true }).expect(200);
    expect(updated.body).toMatchObject({ id, allows_shipping: true });
  });

  it('maps prepared season writes and validates the public paginated list through HTTP', async () => {
    const input = { name: `http-season-${suffix}`, start_date: '1873-05-01', end_date: '1873-07-01' };
    const created = await request(preparedApp.getHttpServer()).post('/api/v1/admin/seasons').send(input).expect(201);
    expect(created.body).toMatchObject({ ...input, status: 'active' });
    const id = (created.body as { id: string }).id;
    expect(typeof id).toBe('string');
    seasonIds.push(Number(id));
    const updated = await request(preparedApp.getHttpServer()).put(`/api/v1/admin/seasons/${id}`)
      .send({ ...input, start_date: '1873-07-01', end_date: '1873-08-01' }).expect(200);
    expect(updated.body).toMatchObject({ status: 'upcoming' });
    const adminList = await request(preparedApp.getHttpServer()).get('/api/v1/admin/seasons').expect(200);
    expect(Array.isArray(adminList.body)).toBe(true);
    expect((adminList.body as Array<{ id: string }>).some((season) => season.id === id)).toBe(true);
    await request(preparedApp.getHttpServer()).put('/api/v1/admin/seasons/2147483647').send(input).expect(404);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/seasons')
      .send({ ...input, end_date: '1873-02-01' }).expect(422);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/seasons')
      .send({ ...input, name: 42 }).expect(422);
    const list = await request(preparedApp.getHttpServer()).get('/api/v1/seasons?page=1&limit=10&status=upcoming').expect(200);
    expect(list.body).toMatchObject({ meta: { page: 1, limit: 10 } });
    await request(preparedApp.getHttpServer()).get('/api/v1/seasons?page=0').expect(422);
    await request(preparedApp.getHttpServer()).get('/api/v1/seasons?limit=101').expect(422);
  });

});

if (process.env.MONAT_REQUIRE_DB === '1' && !databaseConfigured) {
  throw new Error('Catalog integration tests require NODE_ENV=test and a configured _test database');
}
