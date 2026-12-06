import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { TypeOrmModule } from '@nestjs/typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';
import { PublicProductsController } from '../project/src/modules/catalog/public-products.controller.js';
import { PublicProductsService } from '../project/src/modules/catalog/public-products.service.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { ProductImage } from '../project/src/modules/catalog/entities/product-image.entity.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { BoxItem } from '../project/src/modules/catalog/entities/box-item.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Recipe } from '../project/src/modules/grandmas/entities/recipe.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { SeasonService } from '../project/src/modules/catalog/season.service.js';
import { StoreDate } from '../project/src/modules/catalog/seasons.controller.js';
import { GrandmasService } from '../project/src/modules/grandmas/grandmas.service.js';
import { VoicePageUrl } from '../project/src/modules/grandmas/voice-page-url.js';
import { ProductRatingsService } from '../project/src/modules/reviews/product-ratings.service.js';
import { ProductPopularityService } from '../project/src/modules/orders/product-popularity.service.js';
import { PublicSettingsController } from '../project/src/modules/identity/public-settings.controller.js';
import { PublicSettingsService } from '../project/src/modules/identity/public-settings.service.js';
import { SystemSetting } from '../project/src/modules/identity/entities/system-setting.entity.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('Public products E2E requires a configured _test database');
(configured ? describe : describe.skip)('Public products API (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;

  beforeAll(async () => {
    const entities = [Product, ProductImage, Box, BoxItem, Category, Season, Grandma, Recipe, VoiceMessage, SystemSetting];
    const module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({ ...createDataSourceOptions(), entities }),
        TypeOrmModule.forFeature(entities),
      ],
      controllers: [PublicProductsController, PublicSettingsController],
      providers: [
        PublicProductsService,
        PublicSettingsService,
        { provide: SeasonService, useValue: { status: () => 'active' } },
        { provide: StoreDate, useValue: { today: () => '2026-12-02' } },
        { provide: GrandmasService, useValue: { findActiveVoicesByIds: async () => [] } },
        { provide: VoicePageUrl, useValue: { forUuid: (uuid: string) => `/voice/${uuid}` } },
        { provide: ProductRatingsService, useValue: { ratingsFor: async () => new Map(), addRatingSort: (query: unknown) => query } },
        { provide: ProductPopularityService, useValue: { addPopularitySort: (query: unknown) => query } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    db = app.get(DataSource);
  });

  afterAll(async () => { if (app) await app.close(); });

  it('lists only active products by channel and hides inactive product details', async () => {
    const suffix = randomUUID();
    const grandma = await db.getRepository(Grandma).save({ name: `جدّة ${suffix}`, status: 'active' });
    const category = await db.getRepository(Category).save({ name: `فئة ${suffix}`, status: 'active', allows_shipping: true });
    const repo = db.getRepository(Product);
    const common = {
      grandma_id: grandma.id, category_id: category.id, sale_unit: 'قطعة', price: '12.00', stock: '3',
      fulfillment_type: 'ready' as const, allow_scheduling: false,
      channel_regular: true, channel_shipping: false, channel_event: false,
    };
    const regular = await repo.save({ ...common, name: `منتج ${suffix}`, status: 'active' });
    const shippingOnly = await repo.save({ ...common, name: `شحن ${suffix}`, status: 'active', channel_regular: false, channel_shipping: true });
    const hidden = await repo.save({ ...common, name: `مخفي ${suffix}`, status: 'hidden' });
    const cookedCategory = await db.getRepository(Category).findOneByOrFail({ system_key: 'cooked_food' });
    const legacyCookedShipping = await repo.save({
      ...common,
      category_id: cookedCategory.id,
      name: `legacy-cooked-shipping-${suffix}`,
      status: 'active',
      channel_regular: false,
      channel_shipping: true,
    });
    try {
      const regularResponse = await request(app.getHttpServer()).get('/api/v1/products').expect(200);
      const regularRows = (regularResponse.body as { data: Array<Record<string, unknown>> }).data;
      expect(regularRows.find(({ id }) => id === String(regular.id))).toMatchObject({ name: regular.name, rating_avg: null, availability: 'available' });
      expect(regularRows.some(({ id }) => id === String(shippingOnly.id) || id === String(hidden.id))).toBe(false);
      expect(JSON.stringify(regularResponse.body)).not.toContain('_en');

      const shippingResponse = await request(app.getHttpServer()).get('/api/v1/products').query({ channel: 'shipping' }).expect(200);
      const shippingRows = (shippingResponse.body as { data: Array<Record<string, unknown>> }).data;
      expect(shippingRows.some(({ id }) => id === String(shippingOnly.id))).toBe(true);
      expect(shippingRows.some(({ id }) => id === String(legacyCookedShipping.id))).toBe(false);
      expect(shippingRows.some(({ id }) => id === String(hidden.id))).toBe(false);
      await request(app.getHttpServer()).get(`/api/v1/products/${hidden.id}`).expect(404);
      await request(app.getHttpServer()).get('/api/v1/products?limit=0').expect(422);
    } finally {
      await repo.delete([regular.id, shippingOnly.id, hidden.id, legacyCookedShipping.id]);
      await db.getRepository(Grandma).delete(grandma.id);
      await db.getRepository(Category).delete(category.id);
    }
  });

  it('applies combined catalog filters, computes availability, and projects box contents', async () => {
    const suffix = randomUUID();
    const grandma = await db.getRepository(Grandma).save({ name: `Ø¬Ø¯Ù‘Ø© ${suffix}`, status: 'active' });
    const otherGrandma = await db.getRepository(Grandma).save({ name: `Ø¬Ø¯Ù‘Ø© Ø£Ø®Ø±Ù‰ ${suffix}`, status: 'active' });
    const category = await db.getRepository(Category).save({ name: `ÙØ¦Ø© ${suffix}`, status: 'active', allows_shipping: true });
    const hiddenCategory = await db.getRepository(Category).save({ name: `ÙØ¦Ø© Ù…Ø®ÙÙŠØ© ${suffix}`, status: 'hidden', allows_shipping: true });
    const season = await db.getRepository(Season).save({ name: `Ù…ÙˆØ³Ù… ${suffix}`, start_date: '2026-01-01', end_date: '2027-01-01' });
    const products = db.getRepository(Product);
    const common = {
      grandma_id: grandma.id, category_id: category.id, season_id: season.id, sale_unit: 'Ù‚Ø·Ø¹Ø©', price: '12.00', stock: '3',
      fulfillment_type: 'ready' as const, allow_scheduling: false,
      channel_regular: true, channel_shipping: false, channel_event: false,
    };
    const target = await products.save({ ...common, name: `Ù…Ø¹Ù…ÙˆÙ„ ${suffix}`, status: 'active' });
    const wrongGrandma = await products.save({ ...common, grandma_id: otherGrandma.id, name: `Ù…Ø¹Ù…ÙˆÙ„ Ø¢Ø®Ø± ${suffix}`, status: 'active' });
    const wrongSeason = await products.save({ ...common, season_id: null, name: `Ù…Ø¹Ù…ÙˆÙ„ Ø¨Ù„Ø§ Ù…ÙˆØ³Ù… ${suffix}`, status: 'active' });
    const unavailable = await products.save({ ...common, name: `Ù…Ù†ØªØ¬ Ù†ÙØ¯ ${suffix}`, stock: '0', status: 'active' });
    const madeToOrder = await products.save({
      ...common, name: `Ù…Ù†ØªØ¬ Ø­Ø³Ø¨ Ø§Ù„Ø·Ù„Ø¨ ${suffix}`, fulfillment_type: 'made_to_order',
      lead_time_days: 5, allow_scheduling: true, stock: null, status: 'active',
    });
    const hiddenCategoryProduct = await products.save({ ...common, category_id: hiddenCategory.id, name: `Ù…Ø®ÙÙŠ Ø¨Ø§Ù„ÙØ¦Ø© ${suffix}`, status: 'active' });
    const boxProduct = await products.save({ ...common, name: `ØµÙ†Ø¯ÙˆÙ‚ ${suffix}`, status: 'active' });
    const boxes = db.getRepository(Box);
    const boxItems = db.getRepository(BoxItem);
    try {
      await boxes.save({ product_id: boxProduct.id, voice_message_id: null });
      await boxItems.save({ box_id: boxProduct.id, product_id: target.id, item_name: null, quantity: '2' });
      expect(await boxes.findBy({ product_id: target.id })).toEqual([]);

      const filterQueries = [
        { filters: { category_id: category.id, grandma_id: grandma.id, season_id: season.id }, ids: [target.id, unavailable.id, madeToOrder.id, boxProduct.id] },
        { filters: { category_id: category.id, grandma_id: grandma.id, season_id: season.id, q: target.name }, ids: [target.id] },
        { filters: { category_id: category.id, grandma_id: grandma.id, season_id: season.id, q: target.name, availability: 'available' }, ids: [target.id] },
      ];
      for (const [index, { filters, ids }] of filterQueries.entries()) {
        const combined = await request(app.getHttpServer()).get('/api/v1/products').query(filters).expect(200);
        expect(combined.body.data.map(({ id }: { id: string }) => id), `filter sequence ${index + 1}`).toEqual(expect.arrayContaining(ids.map(String)));
        expect(combined.body.data, `filter sequence ${index + 1}`).toHaveLength(ids.length);
      }

      const availableIds = async (availability: string) => {
        const response = await request(app.getHttpServer()).get('/api/v1/products').query({ grandma_id: grandma.id, availability }).expect(200);
        return (response.body as { data: Array<{ id: string }> }).data.map(({ id }) => id);
      };
      expect(await availableIds('unavailable')).toContain(String(unavailable.id));
      expect(await availableIds('made_to_order')).toContain(String(madeToOrder.id));

      const boxResponse = await request(app.getHttpServer()).get('/api/v1/products').query({ grandma_id: grandma.id, is_box: true }).expect(200);
      const projectedBox = (boxResponse.body as { data: Array<Record<string, unknown>> }).data.find(({ id }) => id === String(boxProduct.id));
      expect(projectedBox).toMatchObject({ is_box: true, box: { items: [{ product_id: String(target.id), quantity: 2 }] } });
      await request(app.getHttpServer()).get(`/api/v1/products/${hiddenCategoryProduct.id}`).expect(404);
      const nonBoxes = await request(app.getHttpServer()).get('/api/v1/products').query({ grandma_id: grandma.id, is_box: false }).expect(200);
      const nonBoxIds = (nonBoxes.body as { data: Array<{ id: string }> }).data.map(({ id }) => id);
      expect(nonBoxIds).toContain(String(target.id));
      expect(nonBoxIds).not.toContain(String(boxProduct.id));
    } finally {
      await boxItems.delete({ box_id: boxProduct.id });
      await boxes.delete({ product_id: boxProduct.id });
      await products.delete([target.id, wrongGrandma.id, wrongSeason.id, unavailable.id, madeToOrder.id, hiddenCategoryProduct.id, boxProduct.id]);
      await db.getRepository(Grandma).delete([grandma.id, otherGrandma.id]);
      await db.getRepository(Season).delete(season.id);
      await db.getRepository(Category).delete([category.id, hiddenCategory.id]);
    }
  });

  it('orders by basic sorts with id tie-breakers and returns empty overflow pages', async () => {
    const suffix = randomUUID();
    const grandma = await db.getRepository(Grandma).save({ name: `Ø¬Ø¯Ù‘Ø© ${suffix}`, status: 'active' });
    const category = await db.getRepository(Category).save({ name: `ÙØ¦Ø© ${suffix}`, status: 'active', allows_shipping: true });
    const repo = db.getRepository(Product);
    const base = {
      grandma_id: grandma.id, category_id: category.id, sale_unit: 'Ù‚Ø·Ø¹Ø©', stock: '2',
      fulfillment_type: 'ready' as const, allow_scheduling: false,
      channel_regular: true, channel_shipping: false, channel_event: false, status: 'active' as const,
    };
    const first = await repo.save({ ...base, name: `Ø£ ${suffix}`, price: '10.00' });
    const second = await repo.save({ ...base, name: `Ø¨ ${suffix}`, price: '10.00' });
    const expensive = await repo.save({ ...base, name: `Ø¬ ${suffix}`, price: '20.00' });
    try {
      const query = (sort: string, page = 1) => request(app.getHttpServer()).get('/api/v1/products').query({ grandma_id: grandma.id, sort, page, limit: 1 });
      const ascending = await query('price_asc').expect(200);
      expect(ascending.body.data[0].id).toBe(String(second.id));
      expect(ascending.body.meta).toMatchObject({ page: 1, limit: 1, total: 3, total_pages: 3 });
      expect((await query('price_asc', 2).expect(200)).body.data[0].id).toBe(String(first.id));
      expect((await query('price_desc').expect(200)).body.data[0].id).toBe(String(expensive.id));
      const overflow = await query('newest', 9).expect(200);
      expect(overflow.body).toMatchObject({ data: [], meta: { page: 9, limit: 1, total: 3, total_pages: 3 } });
    } finally {
      await repo.delete([first.id, second.id, expensive.id]);
      await db.getRepository(Grandma).delete(grandma.id);
      await db.getRepository(Category).delete(category.id);
    }
  });

  it('returns only public settings fields', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/settings/public').expect(200);
    expect(Object.keys(response.body).sort()).toEqual(['currency', 'platform_name']);
    expect(response.body.currency).toBe('SYP');
  });
});
