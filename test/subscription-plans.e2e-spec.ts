import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.JWT_ACCESS_SECRET ??= '0123456789abcdef0123456789abcdef';
  process.env.REDIS_URL ??= 'redis://localhost:6379';
  process.env.SMS_PROVIDER ??= 'console';
  process.env.PUBLIC_WEB_ORIGIN ??= 'https://monat.example.test';
});

vi.mock('../project/src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Auth throttling is outside this suite'); }
  },
}));
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../project/src/common/filters/http-exception.filter.js';
import { ConfiguredMediaStorage, MediaStorage } from '../project/src/common/storage/media-storage.js';
import { AppModule } from '../project/src/app.module.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { BoxItem } from '../project/src/modules/catalog/entities/box-item.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { ProductsService } from '../project/src/modules/catalog/products.service.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { ActivityLog } from '../project/src/modules/identity/entities/activity-log.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { Permission } from '../project/src/modules/identity/entities/permission.entity.js';
import { UserPermission } from '../project/src/modules/identity/entities/user-permission.entity.js';
import { User, UserRole } from '../project/src/modules/identity/entities/user.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Subscription } from '../project/src/modules/subscriptions/entities/subscription.entity.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME);
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('Subscription plan HTTP tests require a configured _test database');

const describeDatabase = configured ? describe : describe.skip;

describeDatabase('Subscription plan routes with PostgreSQL and real guards', () => {
  let app: INestApplication;
  let db: DataSource;
  let mediaDirectory: string;
  const suffix = randomUUID();
  let grandma: Grandma;
  let otherGrandma: Grandma;
  let category: Category;
  let boxProduct: Product;
  let unreferencedBoxProduct: Product;
  let season: Season;
  let superAdmin: User;
  let customer: User;
  let editor: User;
  let planId: number;
  let createdPlanId: number;
  let unavailablePlanId: number;
  let zone: DeliveryZone;
  let address: Address;
  let subscriptionId: number;
  let superAdminToken: string;
  let customerToken: string;
  let editorToken: string;
  const fixtureUser = { first_name: 'اختبار', last_name: 'خطة', password_hash: 'fixture' };

  const grant = async (key: string) => {
    await db.getRepository(Permission).createQueryBuilder().insert().values({ key }).orIgnore().execute();
    const permission = await db.getRepository(Permission).findOneByOrFail({ key });
    await db.getRepository(UserPermission).save({ user_id: editor.id, permission_id: permission.id });
  };
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    mediaDirectory = await mkdtemp(join(tmpdir(), 'monat-subscription-plan-media-'));
    const mediaStorage = new ConfiguredMediaStorage(new ConfigService({
      STORAGE_PROVIDER: 'local',
      LOCAL_MEDIA_DIRECTORY: mediaDirectory,
      MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/',
    }));
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MediaStorage).useValue(mediaStorage)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    db = app.get(DataSource);

    const tokenFor = (userId: number) => new JwtService().sign({ sub: userId }, {
      secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'), algorithm: 'HS256',
    });
    superAdmin = await db.getRepository(User).save({ ...fixtureUser, role: UserRole.SUPER_ADMIN, phone: `s${suffix.slice(0, 18)}` });
    customer = await db.getRepository(User).save({ ...fixtureUser, role: UserRole.CUSTOMER, phone: `c${suffix.slice(0, 18)}` });
    editor = await db.getRepository(User).save({ ...fixtureUser, role: UserRole.ADMIN, phone: `e${suffix.slice(0, 18)}` });
    superAdminToken = tokenFor(superAdmin.id);
    customerToken = tokenFor(customer.id);
    editorToken = tokenFor(editor.id);

    category = await db.getRepository(Category).save({ name: `plan-http-${suffix}`, status: 'active', allows_shipping: true });
    grandma = await db.getRepository(Grandma).save({ name: `plan-http-${suffix}`, status: 'active' });
    otherGrandma = await db.getRepository(Grandma).save({ name: `plan-http-other-${suffix}`, status: 'active' });
    season = await db.getRepository(Season).save({ name: `plan-http-${suffix}`, start_date: '2026-01-01', end_date: '2026-12-31' });
    boxProduct = await db.getRepository(Product).save({
      grandma_id: grandma.id, category_id: category.id, season_id: season.id, name: `plan-box-${suffix}`,
      price: '99.00', sale_unit: 'صندوق', status: 'active', fulfillment_type: 'ready', stock: '5',
      allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false,
    });
    await db.getRepository(Box).save({ product_id: boxProduct.id, voice_message_id: null });
    await db.getRepository(BoxItem).save({ box_id: boxProduct.id, product_id: null, item_name: 'اختبار', quantity: '1' });
    unreferencedBoxProduct = await db.getRepository(Product).save({
      grandma_id: grandma.id, category_id: category.id, name: `unreferenced-box-${suffix}`,
      price: '77.00', sale_unit: 'صندوق', status: 'active', fulfillment_type: 'ready', stock: '3',
      allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false,
    });
    await db.getRepository(Box).save({ product_id: unreferencedBoxProduct.id, voice_message_id: null });
    await db.getRepository(BoxItem).save({ box_id: unreferencedBoxProduct.id, product_id: null, item_name: 'اختبار', quantity: '1' });
    const plan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id, season_id: season.id, box_id: boxProduct.id, plan_type: 'weekly', name: `active-${suffix}`,
      image_url: null, price: '10.00', duration_days: 7, deliveries_count: 1, availability_status: 'active',
    });
    planId = plan.id;
    zone = await createTestDeliveryZone(db, {
      name: `plan-http-${suffix}`,
      fee: '1.00',
      isActive: true,
    });
    address = await createTestAddress(db, {
      user_id: customer.id, zone, street: 'Test', phone: customer.phone, is_default: true,
    });
    const subscription = await db.getRepository(Subscription).save({
      plan_id: planId, customer_id: customer.id, address_id: address.id, status: 'pending_payment', start_date: '2026-12-01',
      end_date: null, payment_method_id: null, payment_deadline: null, subtotal: '10.00', fee_amount: '1.00', total_price: '11.00',
    });
    subscriptionId = subscription.id;
  }, 30000);

  afterAll(async () => {
    if (db?.isInitialized) {
      const strayPlans = await db.getRepository(SubscriptionPlan).findBy({ name: `new-${suffix}` });
      if (strayPlans.length) {
        const strayIds = strayPlans.map((row) => row.id);
        await db.getRepository(ActivityLog).delete(strayIds.map((id) => ({ entity_type: 'subscription_plan', entity_id: id })));
        await db.getRepository(SubscriptionPlan).delete(strayIds);
      }
      const planIds = [planId, createdPlanId, unavailablePlanId].filter(Boolean);
      if (subscriptionId) await db.getRepository(Subscription).delete(subscriptionId);
      if (address) await db.getRepository(Address).delete(address.id);
      if (zone) await db.getRepository(DeliveryZone).delete(zone.id);
      if (planIds.length) await db.getRepository(ActivityLog).delete({ entity_type: 'subscription_plan', entity_id: planIds[0] });
      if (createdPlanId) await db.getRepository(ActivityLog).delete({ entity_type: 'subscription_plan', entity_id: createdPlanId });
      if (planIds.length) await db.getRepository(SubscriptionPlan).delete(planIds);
      if (boxProduct) {
        await db.getRepository(BoxItem).delete({ box_id: boxProduct.id });
        await db.getRepository(Box).delete({ product_id: boxProduct.id });
        await db.getRepository(Product).delete(boxProduct.id);
      }
      if (unreferencedBoxProduct) {
        await db.getRepository(BoxItem).delete({ box_id: unreferencedBoxProduct.id });
        await db.getRepository(Box).delete({ product_id: unreferencedBoxProduct.id });
        await db.getRepository(Product).delete(unreferencedBoxProduct.id);
      }
      if (season) await db.getRepository(Season).delete(season.id);
      if (grandma) await db.getRepository(Grandma).delete(grandma.id);
      if (otherGrandma) await db.getRepository(Grandma).delete(otherGrandma.id);
      if (category) await db.getRepository(Category).delete(category.id);
      if (superAdmin) await db.getRepository(ActivityLog).delete({ user_id: superAdmin.id });
      if (editor) await db.getRepository(ActivityLog).delete({ user_id: editor.id });
      if (editor) await db.getRepository(UserPermission).delete({ user_id: editor.id });
      if (superAdmin) await db.getRepository(User).delete(superAdmin.id);
      if (customer) await db.getRepository(User).delete(customer.id);
      if (editor) await db.getRepository(User).delete(editor.id);
    }
    if (app) await app.close();
    if (mediaDirectory) await rm(mediaDirectory, { recursive: true, force: true });
  }, 30000);

  it('enforces permissions and validation, serves public/admin projections, and audits CRUD', async () => {
    const server = app.getHttpServer();
    const publicList = await request(server).get('/api/v1/subscription-plans').expect(200);
    expect(publicList.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: String(planId), price: 10 })]));
    const publicPlanRow = publicList.body.data.find((row: { id: string }) => row.id === String(planId));
    expect(publicPlanRow.box.price).toBe(99);
    expect(publicPlanRow.box.category).not.toHaveProperty('allows_shipping');
    expect(typeof publicPlanRow.id).toBe('string');
    expect(typeof publicPlanRow.grandma.id).toBe('string');
    expect(publicPlanRow.season_id).toBe(String(season.id));
    expect(typeof publicPlanRow.box.grandma.id).toBe('string');
    expect(typeof publicPlanRow.box.id).toBe('string');
    expect(publicPlanRow.box.id).toBe(String(boxProduct.id));
    expect(typeof publicPlanRow.box.category.id).toBe('string');
    expect(publicPlanRow.box.category.id).toBe(String(category.id));
    expect(publicPlanRow.box.box.voice_message_id).toBeNull();
    expect(typeof publicPlanRow.box.box.items[0].id).toBe('string');
    expect(publicPlanRow.box.box.items[0].product_id).toBeNull();
    const filteredPublicList = await request(server).get('/api/v1/subscription-plans')
      .query({ page: 1, limit: 1, plan_type: 'weekly', grandma_id: grandma.id }).expect(200);
    expect(filteredPublicList.body.data.map((row: { id: string }) => row.id)).toEqual([String(planId)]);
    expect(filteredPublicList.body.meta).toMatchObject({ page: 1, limit: 1, total: 1, total_pages: 1 });
    await request(server).get('/api/v1/subscription-plans').query({ grandma_id: String(grandma.id) }).expect(200);
    await request(server).get('/api/v1/subscription-plans').query({ grandma_id: 'true' }).expect(422);
    await request(server).get('/api/v1/subscription-plans').query({ grandma_id: [String(grandma.id), 'bad'] }).expect(422);
    await request(server).get('/api/v1/subscription-plans').query({ page: 0 }).expect(422);
    await request(server).get('/api/v1/subscription-plans').query({ page: '999999999999999999999' }).expect(200)
      .expect(({ body }) => expect(body.data).toEqual([]));
    await request(server).get('/api/v1/subscription-plans').query({ plan_type: 'monthly' }).expect(422);
    await request(server).get('/api/v1/subscription-plans').query({ unexpected: 'true' }).expect(422);
    await request(server).get('/api/v1/subscription-plans/0').expect(422);
    await request(server).get('/api/v1/subscription-plans/2147483647').expect(404);
    await request(server).get('/api/v1/admin/subscription-plans').expect(401);
    await request(server).get('/api/v1/admin/subscription-plans').set(auth(customerToken)).expect(403);
    await request(server).get('/api/v1/admin/subscription-plans').set(auth(editorToken)).expect(403);

    await grant('subscriptions.view');
    await request(server).post('/api/v1/admin/subscription-plans').set(auth(editorToken)).send({}).expect(403);
    await request(server).put(`/api/v1/admin/subscription-plans/${planId}`).set(auth(editorToken)).send({}).expect(403);
    await request(server).delete(`/api/v1/admin/subscription-plans/${planId}`).set(auth(editorToken)).expect(403);
    await grant('subscriptions.manage_plans');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=', 'base64');
    const planOnlyUpload = await request(server).post('/api/v1/admin/uploads/images').set(auth(editorToken))
      .attach('file', png, 'plan-image.png').expect(201);
    expect(planOnlyUpload.body.url).toMatch(/^https:\/\/media\.example\.test\/images\/[\da-f-]+\.png$/);
    await grant('products.create_edit');
    const uploadedImage = await request(server).post('/api/v1/admin/uploads/images').set(auth(editorToken))
      .attach('file', png, 'plan-image.png').expect(201);
    const imageUrl = uploadedImage.body.url as string;
    expect(imageUrl).toMatch(/^https:\/\/media\.example\.test\/images\/[\da-f-]+\.png$/);
    expect(await readFile(join(mediaDirectory, decodeURIComponent(new URL(imageUrl).pathname.slice(1))))).toEqual(png);
    await request(server).post('/api/v1/admin/uploads/images').set(auth(editorToken))
      .attach('file', Buffer.from('not an image'), 'invalid.png').expect(415);
    expect(await readdir(join(mediaDirectory, 'images'))).toHaveLength(2);
    const adminList = await request(server).get('/api/v1/admin/subscription-plans').set(auth(editorToken))
      .query({ page: 1, limit: 20, plan_type: 'weekly', grandma_id: grandma.id, availability_status: 'active' }).expect(200);
    expect(adminList.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: String(planId), box: expect.objectContaining({ price: 99 }) })]));
    const adminPlanRow = adminList.body.data.find((row: { id: string }) => row.id === String(planId));
    expect(adminPlanRow.box.category).toHaveProperty('allows_shipping', true);
    expect(typeof adminPlanRow.id).toBe('string');
    expect(typeof adminPlanRow.grandma.id).toBe('string');
    expect(adminPlanRow.season_id).toBe(String(season.id));
    expect(typeof adminPlanRow.box.id).toBe('string');
    expect(adminPlanRow.box.id).toBe(String(boxProduct.id));
    expect(typeof adminPlanRow.box.category.id).toBe('string');
    expect(adminPlanRow.box.box.voice_message_id).toBeNull();
    expect(typeof adminPlanRow.box.box.items[0].id).toBe('string');
    expect(adminPlanRow.box.box.items[0].product_id).toBeNull();
    await request(server).get('/api/v1/admin/subscription-plans').set(auth(editorToken)).query({ availability_status: 'bad' }).expect(422);
    await request(server).get('/api/v1/admin/subscription-plans').set(auth(editorToken)).query({ limit: 101 }).expect(422);
    await request(server).get('/api/v1/admin/subscription-plans/2147483647').set(auth(editorToken)).expect(404);
    await request(server).put('/api/v1/admin/subscription-plans/2147483647').set(auth(editorToken)).send({
      grandma_id: grandma.id, season_id: null, box_id: boxProduct.id, plan_type: 'weekly', name: 'missing',
      price: 1, duration_days: 1, deliveries_count: 1, availability_status: 'active',
    }).expect(404);
    await request(server).delete('/api/v1/admin/subscription-plans/2147483647').set(auth(editorToken)).expect(404);

    const productUpdateWithoutBox = (product: Product) => ({
      grandma_id: product.grandma_id, category_id: product.category_id, season_id: product.season_id,
      name: product.name, price: Number(product.price), sale_unit: product.sale_unit,
      status: product.status, fulfillment_type: product.fulfillment_type, stock: Number(product.stock),
      allow_scheduling: product.allow_scheduling,
      channels: { regular: product.channel_regular, shipping: product.channel_shipping, event: product.channel_event },
    });
    await request(server).put(`/api/v1/admin/products/${boxProduct.id}`).set(auth(superAdminToken))
      .send(productUpdateWithoutBox(boxProduct)).expect(422);
    expect(await db.getRepository(Box).existsBy({ product_id: boxProduct.id })).toBe(true);
    expect(await db.getRepository(BoxItem).countBy({ box_id: boxProduct.id })).toBe(1);

    const productTriggerSuffix = suffix.replaceAll('-', '');
    const productTriggerName = `fail_product_audit_${productTriggerSuffix}`;
    const productFunctionName = `fail_product_audit_fn_${productTriggerSuffix}`;
    await db.query(`CREATE FUNCTION "${productFunctionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'product.update' THEN RAISE EXCEPTION 'test product audit failure'; END IF; RETURN NEW; END; $$`);
    await db.query(`CREATE TRIGGER "${productTriggerName}" BEFORE INSERT ON "activity_logs" FOR EACH ROW EXECUTE FUNCTION "${productFunctionName}"()`);
    try {
      await request(server).put(`/api/v1/admin/products/${unreferencedBoxProduct.id}`).set(auth(superAdminToken))
        .send(productUpdateWithoutBox(unreferencedBoxProduct)).expect(500);
      expect(await db.getRepository(Product).findOneByOrFail({ id: unreferencedBoxProduct.id }))
        .toMatchObject({ name: unreferencedBoxProduct.name, price: unreferencedBoxProduct.price });
      expect(await db.getRepository(Box).existsBy({ product_id: unreferencedBoxProduct.id })).toBe(true);
      expect(await db.getRepository(BoxItem).countBy({ box_id: unreferencedBoxProduct.id })).toBe(1);
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS "${productTriggerName}" ON "activity_logs"`);
      await db.query(`DROP FUNCTION IF EXISTS "${productFunctionName}"()`);
    }
    const removedBox = await request(server).put(`/api/v1/admin/products/${unreferencedBoxProduct.id}`).set(auth(superAdminToken))
      .send(productUpdateWithoutBox(unreferencedBoxProduct)).expect(200);
    expect(removedBox.body).toMatchObject({ id: String(unreferencedBoxProduct.id), is_box: false, box: null });
    expect(await db.getRepository(Box).existsBy({ product_id: unreferencedBoxProduct.id })).toBe(false);
    expect(await db.getRepository(BoxItem).countBy({ box_id: unreferencedBoxProduct.id })).toBe(0);

    await request(server).post('/api/v1/admin/subscription-plans').set(auth(editorToken)).send({ grandma_id: grandma.id }).expect(422);
    await request(server).post('/api/v1/admin/subscription-plans').set(auth(customerToken)).send({}).expect(403);

    const input = {
      grandma_id: grandma.id, season_id: null, box_id: boxProduct.id, plan_type: 'seasonal', name: `new-${suffix}`,
      image_url: imageUrl, price: 12.5, duration_days: 90, deliveries_count: 1, availability_status: 'active',
    };
    const numericStringIds = await request(server).post('/api/v1/admin/subscription-plans').set(auth(editorToken))
      .send({ ...input, name: `numeric-string-ids-${suffix}`, grandma_id: String(grandma.id), box_id: String(boxProduct.id) }).expect(201);
    await request(server).delete(`/api/v1/admin/subscription-plans/${numericStringIds.body.id}`).set(auth(editorToken)).expect(204);
    await db.getRepository(ActivityLog).delete({ entity_type: 'subscription_plan', entity_id: Number(numericStringIds.body.id) });
    const invalidInputs = [
      ['negative price', { ...input, price: -0.01 }],
      ['boolean price', { ...input, price: true }],
      ['array price', { ...input, price: [] }],
      ['numeric string price', { ...input, price: '12.5' }],
      ['zero duration', { ...input, duration_days: 0 }],
      ['boolean duration', { ...input, duration_days: true }],
      ['array duration', { ...input, duration_days: [] }],
      ['numeric string duration', { ...input, duration_days: '90' }],
      ['zero delivery count', { ...input, deliveries_count: 0 }],
      ['boolean delivery count', { ...input, deliveries_count: false }],
      ['array delivery count', { ...input, deliveries_count: [] }],
      ['numeric string delivery count', { ...input, deliveries_count: '1' }],
      ['non-string name', { ...input, name: true }],
      ['boolean grandma id', { ...input, grandma_id: true }],
      ['array grandma id', { ...input, grandma_id: [grandma.id] }],
      ['boolean box id', { ...input, box_id: false }],
      ['array box id', { ...input, box_id: [boxProduct.id] }],
      ['invalid plan type', { ...input, plan_type: 'monthly' }],
      ['invalid image URL', { ...input, image_url: 'not a URI' }],
      ['out-of-range grandma', { ...input, grandma_id: 2147483648 }],
      ['unknown field', { ...input, extra_field: true }],
    ] as const;
    for (const [label, invalidInput] of invalidInputs) {
      const response = await request(server).post('/api/v1/admin/subscription-plans').set(auth(editorToken)).send(invalidInput);
      expect(response.status, label).toBe(422);
    }
    const invalidPlanResponse = await request(server).post('/api/v1/admin/subscription-plans')
      .set(auth(editorToken)).send({ ...input, price: -1, extra_field: true }).expect(422);
    expect(invalidPlanResponse.body.error).toMatchObject({
      code: 'VALIDATION_ERROR', message: expect.stringMatching(/\p{Script=Arabic}/u),
      details: expect.arrayContaining([
        expect.objectContaining({ field: 'price', code: 'MIN', message: expect.stringMatching(/\p{Script=Arabic}/u) }),
        expect.objectContaining({ field: 'extra_field', code: 'WHITELISTVALIDATION', message: expect.stringMatching(/\p{Script=Arabic}/u) }),
      ]),
    });
    const nullImage = await request(server).post('/api/v1/admin/subscription-plans').set(auth(editorToken))
      .send({ ...input, image_url: null });
    if (nullImage.status === 201) {
      const invalidCreatedId = Number(nullImage.body.id);
      await db.getRepository(SubscriptionPlan).delete(invalidCreatedId);
    }
    expect(nullImage.status).toBe(422);

    const created = await request(server).post('/api/v1/admin/subscription-plans').set(auth(editorToken)).send(input).expect(201);
    createdPlanId = Number(created.body.id);
    expect(created.body).toMatchObject({ image_url: imageUrl, price: 12.5, season_id: null, box: { price: 99 }, plan_type: 'seasonal' });
    expect((await db.getRepository(SubscriptionPlan).findOneByOrFail({ id: createdPlanId })).image_url).toBe(imageUrl);
    expect(await db.getRepository(ActivityLog).existsBy({ action: 'subscription_plan.create', entity_type: 'subscription_plan', entity_id: createdPlanId })).toBe(true);

    await request(server).put(`/api/v1/admin/subscription-plans/${createdPlanId}`).set(auth(editorToken)).send({ ...input, price: 14 }).expect(200);
    expect((await db.getRepository(SubscriptionPlan).findOneByOrFail({ id: createdPlanId })).image_url).toBe(imageUrl);
    await request(server).put(`/api/v1/admin/subscription-plans/${createdPlanId}`).set(auth(editorToken))
      .send({ ...input, price: 0 }).expect(200);
    expect((await db.getRepository(SubscriptionPlan).findOneByOrFail({ id: createdPlanId })).price).toBe('0.00');
    await request(server).delete(`/api/v1/admin/subscription-plans/${createdPlanId}`).set(auth(editorToken)).expect(204);
    createdPlanId = 0;

    const unavailable = await request(server).post('/api/v1/admin/subscription-plans').set(auth(editorToken))
      .send({ ...input, name: `unavailable-${suffix}`, availability_status: 'unavailable' }).expect(201);
    unavailablePlanId = Number(unavailable.body.id);
    await request(server).get(`/api/v1/subscription-plans/${unavailablePlanId}`).expect(404);
    const publicSeasonal = await request(server).get('/api/v1/subscription-plans')
      .query({ page: 1, limit: 20, grandma_id: grandma.id, plan_type: 'seasonal' }).expect(200);
    expect(publicSeasonal.body.data).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: String(unavailablePlanId) })]));
    const adminUnavailable = await request(server).get('/api/v1/admin/subscription-plans')
      .set(auth(editorToken)).query({ availability_status: 'unavailable', grandma_id: grandma.id }).expect(200);
    expect(adminUnavailable.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: String(unavailablePlanId), availability_status: 'unavailable' })]));
    await request(server).get(`/api/v1/admin/subscription-plans/${unavailablePlanId}`).set(auth(editorToken))
      .expect(200).expect(({ body }) => expect(body).toMatchObject({ id: String(unavailablePlanId), availability_status: 'unavailable' }));
    await request(server).delete(`/api/v1/admin/subscription-plans/${unavailablePlanId}`).set(auth(editorToken)).expect(204);
    unavailablePlanId = 0;

    const snapshotUpdate = {
      grandma_id: grandma.id, season_id: season.id, box_id: boxProduct.id, plan_type: 'weekly',
      name: `active-${suffix}`, price: 23.45, duration_days: 7, deliveries_count: 1, availability_status: 'active',
    };
    await request(server).put(`/api/v1/admin/subscription-plans/${planId}`).set(auth(editorToken)).send(snapshotUpdate).expect(200);
    expect(await db.getRepository(Subscription).findOneByOrFail({ id: subscriptionId }))
      .toMatchObject({ subtotal: '10.00', total_price: '11.00' });

    await request(server).put(`/api/v1/admin/subscription-plans/${planId}`).set(auth(superAdminToken))
      .send({ ...snapshotUpdate, grandma_id: otherGrandma.id }).expect(422);

    const triggerSuffix = suffix.replaceAll('-', '');
    const triggerName = `fail_plan_audit_${triggerSuffix}`;
    const functionName = `fail_plan_audit_fn_${triggerSuffix}`;
    await db.query(`CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'subscription_plan.update' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END; $$`);
    await db.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON "activity_logs" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
    const previousPlan = await db.getRepository(SubscriptionPlan).findOneByOrFail({ id: planId });
    const previousUpdateLogs = await db.getRepository(ActivityLog).countBy({ action: 'subscription_plan.update', entity_type: 'subscription_plan', entity_id: planId });
    try {
      await request(server).put(`/api/v1/admin/subscription-plans/${planId}`).set(auth(editorToken))
        .send({ ...snapshotUpdate, price: 31.75, name: `audit-rollback-${suffix}` }).expect(500);
      const rolledBackPlan = await db.getRepository(SubscriptionPlan).findOneByOrFail({ id: planId });
      expect(rolledBackPlan).toMatchObject({ price: previousPlan.price, name: previousPlan.name });
      expect(await db.getRepository(ActivityLog).countBy({ action: 'subscription_plan.update', entity_type: 'subscription_plan', entity_id: planId }))
        .toBe(previousUpdateLogs);
      expect(await db.getRepository(Subscription).findOneByOrFail({ id: subscriptionId }))
        .toMatchObject({ subtotal: '10.00', total_price: '11.00' });
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON "activity_logs"`);
      await db.query(`DROP FUNCTION IF EXISTS "${functionName}"()`);
    }

    await db.getRepository(Grandma).update({ id: grandma.id }, { status: 'unavailable' });
    const grandmaDetail = await request(server).get(`/api/v1/grandmas/${grandma.id}`).expect(200);
    expect(grandmaDetail.body).toMatchObject({ id: String(grandma.id), status: 'unavailable' });
    expect(grandmaDetail.body).not.toHaveProperty('admin_phone');
    expect(grandmaDetail.body).not.toHaveProperty('order_hours_from');
    expect(grandmaDetail.body).not.toHaveProperty('order_hours_to');
    const grandmaList = await request(server).get('/api/v1/grandmas').query({ page: 1, limit: 100 }).expect(200);
    expect(grandmaList.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: String(grandma.id), status: 'unavailable' })]));
    const publicPlan = await request(server).get(`/api/v1/subscription-plans/${planId}`).expect(200);
    expect(publicPlan.body).toMatchObject({ id: String(planId), availability_status: 'active' });
    const visiblePlans = await request(server).get('/api/v1/subscription-plans')
      .query({ page: 1, limit: 20, grandma_id: grandma.id, plan_type: 'weekly' }).expect(200);
    expect(visiblePlans.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: String(planId) })]));
    await request(server).get(`/api/v1/admin/subscription-plans/${planId}`).set(auth(editorToken)).expect(200);
    await request(server).delete(`/api/v1/admin/subscription-plans/${planId}`).set(auth(editorToken)).expect(409);
  });

  it('holds a share lock on the box product during Grandma ownership validation', async () => {
    const products = app.get(ProductsService);
    const reader = db.createQueryRunner();
    const writer = db.createQueryRunner();
    await reader.connect();
    await writer.connect();
    await reader.startTransaction();
    await writer.startTransaction();
    let updateFinished = false;
    try {
      await expect(products.boxBelongsToGrandma(reader.manager, boxProduct.id, grandma.id)).resolves.toBe(true);
      const update = writer.manager.getRepository(Product).update({ id: boxProduct.id }, { grandma_id: otherGrandma.id })
        .then(() => { updateFinished = true; });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(updateFinished).toBe(false);
      await reader.commitTransaction();
      await update;
      expect(updateFinished).toBe(true);
      await writer.commitTransaction();
    } finally {
      if (reader.isTransactionActive) await reader.rollbackTransaction();
      if (writer.isTransactionActive) await writer.rollbackTransaction();
      await reader.release();
      await writer.release();
      await db.getRepository(Product).update({ id: boxProduct.id }, { grandma_id: grandma.id });
    }
  });
});
