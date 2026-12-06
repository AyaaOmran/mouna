import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../project/src/app.module.js';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { User, UserRole } from '../project/src/modules/identity/entities/user.entity.js';
import { ActivityLog } from '../project/src/modules/identity/entities/activity-log.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Permission } from '../project/src/modules/identity/entities/permission.entity.js';
import { UserPermission } from '../project/src/modules/identity/entities/user-permission.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';
import { ConfiguredMediaStorage, MediaStorage } from '../project/src/common/storage/media-storage.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import { OrderItem } from '../project/src/modules/orders/entities/order-item.entity.js';
import { Review } from '../project/src/modules/reviews/entities/review.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';

vi.mock('../project/src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Auth throttling is outside this suite'); }
  },
}));

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('App E2E requires a configured _test database');

(configured ? describe : describe.skip)('AppModule (e2e)', () => {
  let app: INestApplication;
  let mediaDirectory: string;

  beforeAll(async () => {
    mediaDirectory = await mkdtemp(join(tmpdir(), 'monat-app-media-'));
    const storage = new ConfiguredMediaStorage(new ConfigService({
      STORAGE_PROVIDER: 'local',
      LOCAL_MEDIA_DIRECTORY: mediaDirectory,
      MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/',
    }));
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MediaStorage).useValue(storage)
      .overrideProvider('TypeOrmModuleOptions')
      .useValue({ ...createDataSourceOptions(), entities: [], autoLoadEntities: true })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mediaDirectory) await rm(mediaDirectory, { recursive: true, force: true });
  });

  it('starts without running migrations or exposing a removed root route', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/').expect(404);
    expect(response.body).toHaveProperty('statusCode', 404);
  });

  it('enforces catalog admin access and commits authorized activity', async () => {
    const server = app.getHttpServer();
    const db = app.get(DataSource);
    const users = db.getRepository(User);
    const fixture = { first_name: 'اختبار', last_name: 'اختبار', password_hash: 'fixture' };
    const customer = await users.save({ ...fixture, role: UserRole.CUSTOMER, phone: randomUUID().slice(0, 18) });
    let admin: User | undefined;
    let editor: User | undefined;
    let planEditor: User | undefined;
    let grandmaId: number | undefined;
    let categoryId: number | undefined;
    let seasonId: number | undefined;
    const name = `اختبار ${randomUUID()}`;
    const tokenFor = (id: number) => new JwtService().sign({ sub: id }, {
      secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
      algorithm: 'HS256',
    });
    try {
      admin = await users.save({ ...fixture, role: UserRole.SUPER_ADMIN, phone: randomUUID().slice(0, 18) });
      editor = await users.save({ ...fixture, role: UserRole.ADMIN, phone: randomUUID().slice(0, 18) });
      planEditor = await users.save({ ...fixture, role: UserRole.ADMIN, phone: randomUUID().slice(0, 18) });
      const permissions = db.getRepository(Permission);
      const grantTo = async (userId: number, key: string) => {
        await permissions.createQueryBuilder().insert().values({ key }).orIgnore().execute();
        const permission = await permissions.findOneByOrFail({ key });
        await db.getRepository(UserPermission).save({ user_id: userId, permission_id: permission.id });
      };
      const grant = (key: string) => grantTo(editor!.id, key);
      await grant('grandmas.create_edit');
      await grant('products.create_edit');
      await grantTo(planEditor.id, 'subscriptions.manage_plans');
      const customerToken = tokenFor(customer.id);
      const adminToken = tokenFor(admin.id);
      await request(server).get('/api/v1/categories').expect(200);
      for (const path of ['/admin/categories', '/admin/seasons', '/admin/grandmas', '/admin/products']) {
        await request(server).get(`/api/v1${path}`).expect(401);
        await request(server).get(`/api/v1${path}`).auth(customerToken, { type: 'bearer' }).expect(403);
        await request(server).get(`/api/v1${path}`).auth(adminToken, { type: 'bearer' }).expect(200);
      }
      for (const path of ['/admin/uploads/audio', '/admin/uploads/images']) {
        await request(server).post(`/api/v1${path}`).expect(401);
        await request(server).post(`/api/v1${path}`).auth(customerToken, { type: 'bearer' }).expect(403);
      }
      const created = await request(server).post('/api/v1/admin/grandmas').auth(adminToken, { type: 'bearer' })
        .send({ name, status: 'pending' }).expect(201);
      grandmaId = (created.body as { id: number }).id;
      await request(server).put(`/api/v1/admin/grandmas/${grandmaId}`).auth(tokenFor(editor.id), { type: 'bearer' })
        .send({ name, status: 'active' }).expect(403);
      expect(await db.getRepository(Grandma).findOneBy({ id: grandmaId })).toMatchObject({ status: 'pending' });
      await request(server).put(`/api/v1/admin/grandmas/${grandmaId}`).auth(adminToken, { type: 'bearer' })
        .send({ name, status: 'active' }).expect(200);
      const logs = await db.getRepository(ActivityLog).findBy({ user_id: admin.id, entity_type: 'grandma', entity_id: grandmaId });
      expect(logs.map(({ action }) => action).sort()).toEqual(['grandma.create', 'grandma.update']);

      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=', 'base64');
      const mp3 = Buffer.concat([Buffer.from('fffb9064', 'hex'), Buffer.alloc(8192)]);
      const image = await request(server).post('/api/v1/admin/uploads/images').auth(tokenFor(editor.id), { type: 'bearer' })
        .attach('file', png, 'fixture.png').expect(201);
      const planImage = await request(server).post('/api/v1/admin/uploads/images').auth(tokenFor(planEditor.id), { type: 'bearer' })
        .attach('file', png, 'plan-fixture.png').expect(201);
      const audio = await request(server).post('/api/v1/admin/uploads/audio').auth(tokenFor(editor.id), { type: 'bearer' })
        .attach('file', mp3, 'fixture.mp3').expect(201);
      const { url: imageUrl } = image.body as { url: string };
      const { url: planImageUrl } = planImage.body as { url: string };
      const { url: audioUrl } = audio.body as { url: string };
      expect(imageUrl).toMatch(/^https:\/\/media\.example\.test\/images\/[\da-f-]+\.png$/);
      expect(planImageUrl).toMatch(/^https:\/\/media\.example\.test\/images\/[\da-f-]+\.png$/);
      expect(audioUrl).toMatch(/^https:\/\/media\.example\.test\/audio\/[\da-f-]+\.mp3$/);
      expect(await readFile(join(mediaDirectory, new URL(imageUrl).pathname.slice(1)))).toEqual(png);
      expect(await readFile(join(mediaDirectory, new URL(planImageUrl).pathname.slice(1)))).toEqual(png);
      expect(await readFile(join(mediaDirectory, new URL(audioUrl).pathname.slice(1)))).toEqual(mp3);

      const voicePath = `/api/v1/admin/grandmas/${grandmaId}/voice-messages`;
      const voice = await request(server).post(voicePath).auth(tokenFor(editor.id), { type: 'bearer' })
        .send({ title: name, status: 'active', audio_url: audioUrl }).expect(201);
      const voiceId = (voice.body as { id: number }).id;
      expect(await db.getRepository(ActivityLog).existsBy({ user_id: editor.id, action: 'voice_message.create', entity_id: voiceId })).toBe(true);
      const qrPath = `/api/v1/admin/voice-messages/${voiceId}/qr`;
      await request(server).get(qrPath).auth(tokenFor(editor.id), { type: 'bearer' }).expect(403);
      await grant('grandmas.view');
      await request(server).get(qrPath).auth(tokenFor(editor.id), { type: 'bearer' }).expect(200).expect('Content-Type', /image\/png/);

      for (const path of ['categories', 'seasons']) {
        await request(server).get(`/api/v1/admin/${path}`).auth(tokenFor(editor.id), { type: 'bearer' }).expect(200);
      }
      const category = await request(server).post('/api/v1/admin/categories').auth(tokenFor(editor.id), { type: 'bearer' })
        .send({ name, status: 'active', allows_shipping: false }).expect(201);
      const categoryBody = category.body as { id: string };
      expect(typeof categoryBody.id).toBe('string');
      categoryId = Number(categoryBody.id);
      const season = await request(server).post('/api/v1/admin/seasons').auth(tokenFor(editor.id), { type: 'bearer' })
        .send({ name, start_date: '2026-12-01', end_date: '2026-12-31' }).expect(201);
      const seasonBody = season.body as { id: string };
      expect(typeof seasonBody.id).toBe('string');
      seasonId = Number(seasonBody.id);
      const catalogLogs = await db.getRepository(ActivityLog).findBy({ user_id: editor.id });
      expect(catalogLogs.map(({ action, entity_id }) => [action, entity_id])).toEqual(expect.arrayContaining([
        ['category.create', categoryId], ['season.create', seasonId],
      ]));
      const product = {
        grandma_id: grandmaId, category_id: categoryId, name, sale_unit: 'قطعة', price: 10, stock: 2,
        status: 'draft', fulfillment_type: 'ready', allow_scheduling: false, season_id: seasonId,
        channels: { regular: true, shipping: false, event: false },
      };
      await request(server).post('/api/v1/admin/products').auth(tokenFor(editor.id), { type: 'bearer' }).send(product).expect(403);
      const productResponse = await request(server).post('/api/v1/admin/products').auth(adminToken, { type: 'bearer' }).send(product).expect(201);
      expect(productResponse.body).toMatchObject({ season: { id: String(seasonId), status: expect.any(String) } });
      expect(await db.getRepository(ActivityLog).existsBy({ user_id: admin.id, action: 'product.create' })).toBe(true);
      const productUrl = `/api/v1/admin/products/${(productResponse.body as { id: string }).id}`;
      for (const change of [{ price: 11 }, { status: 'active' }]) {
        await request(server).put(productUrl).auth(tokenFor(editor.id), { type: 'bearer' }).send({ ...product, ...change }).expect(403);
      }
      expect(await db.getRepository(Product).findOneBy({ name })).toMatchObject({ price: '10.00', status: 'draft' });
      await grant('products.manage_price_stock');
      await grant('products.manage_availability_publish');
      await request(server).put(productUrl).auth(tokenFor(editor.id), { type: 'bearer' })
        .send({ ...product, price: 11, status: 'active' }).expect(200);
      expect(await db.getRepository(Product).findOneBy({ name })).toMatchObject({ price: '11.00', status: 'active' });
      await request(server).get('/api/v1/admin/products/2147483647').auth(adminToken, { type: 'bearer' }).expect(404);
      await grant('grandmas.change_status');
      await request(server).put(`/api/v1/admin/grandmas/${grandmaId}`).auth(tokenFor(editor.id), { type: 'bearer' })
        .send({ name, status: 'unavailable' }).expect(200);
    } finally {
      if (admin) await db.getRepository(ActivityLog).delete({ user_id: admin.id });
      if (editor) await db.getRepository(ActivityLog).delete({ user_id: editor.id });
      if (categoryId) await db.getRepository(Product).delete({ category_id: categoryId });
      if (categoryId) await db.getRepository(Category).delete(categoryId);
      if (seasonId) await db.getRepository(Season).delete(seasonId);
      if (grandmaId) await db.getRepository(VoiceMessage).delete({ grandma_id: grandmaId });
      await db.getRepository(Grandma).delete({ name });
      if (admin) await users.delete(admin.id);
      if (editor) await users.delete(editor.id);
      if (planEditor) await users.delete(planEditor.id);
      await users.delete(customer.id);
    }
  });

  it('sorts public products by submitted item ratings and delivered regular order counts with pagination', async () => {
    const db = app.get(DataSource);
    const suffix = randomUUID();
    const users = db.getRepository(User);
    const customer = await users.save({ role: UserRole.CUSTOMER, first_name: 'اختبار', last_name: suffix, phone: suffix.slice(0, 20), password_hash: 'test-hash' });
    const grandma = await db.getRepository(Grandma).save({ name: `جدّة ${suffix}`, status: 'active' });
    const category = await db.getRepository(Category).save({ name: `فئة ${suffix}`, status: 'active', allows_shipping: true });
    const products = db.getRepository(Product);
    const common = {
      grandma_id: grandma.id, category_id: category.id, sale_unit: 'قطعة', price: '12.00', stock: '3',
      fulfillment_type: 'ready' as const, allow_scheduling: false,
      channel_regular: true, channel_shipping: false, channel_event: false,
    };
    const lowRated = await products.save({ ...common, name: `منتج أ ${suffix}`, status: 'active' });
    const highRated = await products.save({ ...common, name: `منتج ب ${suffix}`, status: 'active' });
    const reviewOrder = await db.getRepository(Order).save({ customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'delivered', subtotal: '12.00', fee_amount: '0.00', total_amount: '12.00' });
    const lowItem = await db.getRepository(OrderItem).save({ order_id: reviewOrder.id, product_id: lowRated.id, product_name: lowRated.name, quantity: '1', unit_price: '12.00' });
    const highItem = await db.getRepository(OrderItem).save({ order_id: reviewOrder.id, product_id: highRated.id, product_name: highRated.name, quantity: '1', unit_price: '12.00' });
    const reviewRepo = db.getRepository(Review);
    await reviewRepo.save([
      { order_item_id: lowItem.id, product_id: lowRated.id, rating: 2, published_at: new Date() },
      { order_item_id: highItem.id, product_id: highRated.id, rating: 5, published_at: new Date() },
    ]);
    const popularOrder = await db.getRepository(Order).save({ customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'delivered', subtotal: '12.00', fee_amount: '0.00', total_amount: '12.00' });
    await db.getRepository(OrderItem).save({ order_id: popularOrder.id, product_id: lowRated.id, product_name: lowRated.name, quantity: '1', unit_price: '12.00' });
    try {
      const base = `/api/v1/products?grandma_id=${grandma.id}&limit=1`;
      const byRating = await request(app.getHttpServer()).get(`${base}&sort=rating&page=1`).expect(200);
      expect(byRating.body).toMatchObject({ data: [{ id: String(highRated.id), rating_avg: 5 }], meta: { page: 1, limit: 1, total: 2, total_pages: 2 } });
      const ratingPageTwo = await request(app.getHttpServer()).get(`${base}&sort=rating&page=2`).expect(200);
      expect(ratingPageTwo.body.data[0]).toMatchObject({ id: String(lowRated.id), rating_avg: 2 });
      const byPopularity = await request(app.getHttpServer()).get(`${base}&sort=most_ordered&page=1`).expect(200);
      expect(byPopularity.body.data[0].id).toBe(String(lowRated.id));
    } finally {
      await reviewRepo.delete({ product_id: lowRated.id });
      await reviewRepo.delete({ product_id: highRated.id });
      await db.getRepository(Order).delete({ customer_id: customer.id });
      await users.delete(customer.id);
      await products.delete([lowRated.id, highRated.id]);
      await db.getRepository(Grandma).delete(grandma.id);
      await db.getRepository(Category).delete(category.id);
    }
  });

  it('submits reviews over HTTP, projects eligibility, scopes ownership, enforces deadlines, and updates product rating', async () => {
    const db = app.get(DataSource);
    const suffix = randomUUID();
    const users = db.getRepository(User);
    const customer = await users.save({ role: UserRole.CUSTOMER, first_name: 'اختبار', last_name: suffix, phone: suffix.slice(0, 20), password_hash: 'test-hash' });
    const foreignCustomer = await users.save({ role: UserRole.CUSTOMER, first_name: 'اختبار', last_name: `foreign-${suffix}`, phone: `f${suffix.slice(1, 19)}`, password_hash: 'test-hash' });
    const nonCustomer = await users.save({ role: UserRole.ADMIN, first_name: 'اختبار', last_name: `admin-${suffix}`, phone: `a${suffix.slice(1, 19)}`, password_hash: 'test-hash' });
    const grandma = await db.getRepository(Grandma).save({ name: `جدّة مراجعات ${suffix}`, status: 'active' });
    const category = await db.getRepository(Category).save({ name: `فئة مراجعات ${suffix}`, status: 'active', allows_shipping: true });
    const product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `منتج مراجعات ${suffix}`,
      sale_unit: 'قطعة',
      price: '12.00',
      stock: '5',
      fulfillment_type: 'ready',
      status: 'active',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });
    const orders = db.getRepository(Order);
    const histories = db.getRepository(OrderStatusHistory);
    const items = db.getRepository(OrderItem);
    const order = await orders.save({ customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'delivered', subtotal: '24.00', fee_amount: '0.00', total_amount: '24.00' });
    const reviewItems = await items.save([
      { order_id: order.id, product_id: product.id, product_name: product.name, quantity: '1', unit_price: '12.00' },
      { order_id: order.id, product_id: product.id, product_name: product.name, quantity: '1', unit_price: '12.00' },
    ]);
    const deliveredAt = new Date(Date.now() - 60_000);
    await histories.save({ order_id: order.id, status: 'delivered', changed_by: null, note: null, changed_at: deliveredAt });

    const secret = app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET');
    const tokenFor = (id: number) => new JwtService().sign({ sub: id }, { secret, algorithm: 'HS256' });
    const customerToken = tokenFor(customer.id);
    const foreignToken = tokenFor(foreignCustomer.id);
    const adminToken = tokenFor(nonCustomer.id);
    const server = request(app.getHttpServer());
    try {
      const deadline = new Date(deliveredAt.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const detail = await server.get(`/api/v1/orders/${order.id}`).auth(customerToken, { type: 'bearer' }).expect(200);
      expect(detail.body.review_deadline).toBe(deadline);
      expect(detail.body.items).toMatchObject([
        { id: String(reviewItems[0]!.id), review: null, can_review: true },
        { id: String(reviewItems[1]!.id), review: null, can_review: true },
      ]);
      expect(detail.body.grandma).not.toHaveProperty('rating');
      expect(detail.body.grandma).not.toHaveProperty('rating_avg');

      const firstSubmit = await server.post(`/api/v1/orders/${order.id}/reviews`).auth(customerToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(reviewItems[0]!.id), rating: 5, comment: 'ممتاز' }] }).expect(201);
      expect(firstSubmit.body).toMatchObject([{ order_item_id: String(reviewItems[0]!.id), product_id: String(product.id), rating: 5, comment: 'ممتاز' }]);
      const afterFirst = await server.get(`/api/v1/orders/${order.id}`).auth(customerToken, { type: 'bearer' }).expect(200);
      expect(afterFirst.body.items).toMatchObject([
        { review: { rating: 5, comment: 'ممتاز' }, can_review: false },
        { review: null, can_review: true },
      ]);

      await server.post(`/api/v1/orders/${order.id}/reviews`).auth(customerToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(reviewItems[0]!.id), rating: 2 }] }).expect(409)
        .then(({ body }) => expect(body.code).toBe('REVIEW_ALREADY_EXISTS'));
      await server.post(`/api/v1/orders/${order.id}/reviews`).auth(foreignToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(reviewItems[1]!.id), rating: 1 }] }).expect(404);
      await server.post(`/api/v1/orders/${order.id}/reviews`).auth(adminToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(reviewItems[1]!.id), rating: 1 }] }).expect(403);

      await server.post(`/api/v1/orders/${order.id}/reviews`).auth(customerToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(reviewItems[1]!.id), rating: 1 }] }).expect(201);
      const productResponse = await server.get(`/api/v1/products/${product.id}`).expect(200);
      expect(productResponse.body.rating_avg).toBe(3);
      expect(productResponse.body.grandma).not.toHaveProperty('rating');

      const pendingOrder = await orders.save({ customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'pending', subtotal: '12.00', fee_amount: '0.00', total_amount: '12.00' });
      const pendingItem = await items.save({ order_id: pendingOrder.id, product_id: product.id, product_name: product.name, quantity: '1', unit_price: '12.00' });
      const pending = await server.post(`/api/v1/orders/${pendingOrder.id}/reviews`).auth(customerToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(pendingItem.id), rating: 4 }] }).expect(409);
      expect(pending.body.code).toBe('ORDER_NOT_DELIVERED');

      const expiredOrder = await orders.save({ customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'delivered', subtotal: '12.00', fee_amount: '0.00', total_amount: '12.00' });
      const expiredItem = await items.save({ order_id: expiredOrder.id, product_id: product.id, product_name: product.name, quantity: '1', unit_price: '12.00' });
      await histories.save({ order_id: expiredOrder.id, status: 'delivered', changed_by: null, note: null, changed_at: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) });
      const expired = await server.post(`/api/v1/orders/${expiredOrder.id}/reviews`).auth(customerToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(expiredItem.id), rating: 4 }] }).expect(409);
      expect(expired.body.code).toBe('REVIEW_WINDOW_EXPIRED');
      const expiredDetail = await server.get(`/api/v1/orders/${expiredOrder.id}`).auth(customerToken, { type: 'bearer' }).expect(200);
      expect(expiredDetail.body.review_deadline).not.toBeNull();
      expect(expiredDetail.body.items[0].can_review).toBe(false);
    } finally {
      await db.getRepository(Review).delete({ product_id: product.id });
      await orders.delete({ customer_id: customer.id });
      await items.delete({ order_id: order.id });
      await db.getRepository(Product).delete(product.id);
      await db.getRepository(Grandma).delete(grandma.id);
      await db.getRepository(Category).delete(category.id);
      await users.delete(customer.id);
      await users.delete(foreignCustomer.id);
      await users.delete(nonCustomer.id);
    }
  });

  it('records admin delivery history and then accepts the customer review over HTTP', async () => {
    const db = app.get(DataSource);
    const suffix = randomUUID();
    const users = db.getRepository(User);
    const customer = await users.save({ role: UserRole.CUSTOMER, first_name: 'اختبار', last_name: suffix, phone: suffix.slice(0, 20), password_hash: 'test-hash' });
    const admin = await users.save({ role: UserRole.ADMIN, first_name: 'اختبار', last_name: `admin-${suffix}`, phone: `a${suffix.slice(1, 19)}`, password_hash: 'test-hash' });
    const permissions = db.getRepository(Permission);
    await permissions.createQueryBuilder().insert().values({ key: 'orders.update_status' }).orIgnore().execute();
    const permission = await permissions.findOneByOrFail({ key: 'orders.update_status' });
    await db.getRepository(UserPermission).save({ user_id: admin.id, permission_id: permission.id });
    const grandma = await db.getRepository(Grandma).save({ name: `جدّة تسليم ${suffix}`, status: 'active' });
    const category = await db.getRepository(Category).save({ name: `فئة تسليم ${suffix}`, status: 'active', allows_shipping: true });
    const product = await db.getRepository(Product).save({
      grandma_id: grandma.id, category_id: category.id, name: `منتج تسليم ${suffix}`, sale_unit: 'قطعة',
      price: '12.00', stock: '5', fulfillment_type: 'ready', status: 'active', allow_scheduling: false,
      channel_regular: true, channel_shipping: false, channel_event: false,
    });
    const order = await db.getRepository(Order).save({
      customer_id: customer.id, grandma_id: grandma.id, order_type: 'regular', status: 'ready',
      subtotal: '12.00', fee_amount: '0.00', total_amount: '12.00',
    });
    const item = await db.getRepository(OrderItem).save({
      order_id: order.id, product_id: product.id, product_name: product.name, quantity: '1', unit_price: '12.00',
    });
    const secret = app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET');
    const tokenFor = (id: number) => new JwtService().sign({ sub: id }, { secret, algorithm: 'HS256' });
    const server = request(app.getHttpServer());
    try {
      await server.post(`/api/v1/admin/orders/${order.id}/status`).auth(tokenFor(admin.id), { type: 'bearer' })
        .send({ status: 'out_for_delivery' }).expect(200);
      const deliveredResponse = await server.post(`/api/v1/admin/orders/${order.id}/status`).auth(tokenFor(admin.id), { type: 'bearer' })
        .send({ status: 'delivered' }).expect(200);
      expect(deliveredResponse.body.status).toBe('delivered');
      const deliveredRows = await db.getRepository(OrderStatusHistory).findBy({ order_id: order.id, status: 'delivered' });
      expect(deliveredRows).toHaveLength(1);
      expect(deliveredRows[0]!.changed_by).toBe(admin.id);
      expect(deliveredRows[0]!.changed_at).toBeInstanceOf(Date);

      const customerToken = tokenFor(customer.id);
      const detail = await server.get(`/api/v1/orders/${order.id}`).auth(customerToken, { type: 'bearer' }).expect(200);
      expect(detail.body.items[0]).toMatchObject({ id: String(item.id), review: null, can_review: true });
      const submitted = await server.post(`/api/v1/orders/${order.id}/reviews`).auth(customerToken, { type: 'bearer' })
        .send({ reviews: [{ order_item_id: String(item.id), rating: 5 }] }).expect(201);
      expect(submitted.body).toMatchObject([{ order_item_id: String(item.id), product_id: String(product.id), rating: 5 }]);
    } finally {
      await db.getRepository(Review).delete({ order_item_id: item.id });
      await db.getRepository(Order).delete(order.id);
      await db.getRepository(ActivityLog).delete({ user_id: admin.id });
      await db.getRepository(UserPermission).delete({ user_id: admin.id });
      await users.delete(admin.id);
      await users.delete(customer.id);
      await db.getRepository(Product).delete(product.id);
      await db.getRepository(Grandma).delete(grandma.id);
      await db.getRepository(Category).delete(category.id);
    }
  });

});
