import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { ProductImage } from '../project/src/modules/catalog/entities/product-image.entity.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { BoxItem } from '../project/src/modules/catalog/entities/box-item.entity.js';
import { ProductsService, type ProductInput } from '../project/src/modules/catalog/products.service.js';
import { CategoryService } from '../project/src/modules/catalog/category.service.js';
import { GrandmasService } from '../project/src/modules/grandmas/grandmas.service.js';
import { Recipe } from '../project/src/modules/grandmas/entities/recipe.entity.js';
import { SeasonService } from '../project/src/modules/catalog/season.service.js';
import { PlanBoxReferenceService } from '../project/src/modules/subscriptions/plan-box-reference.service.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { SubscriptionPlansService } from '../project/src/modules/subscriptions/subscription-plans.service.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test')) && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('A configured test database is required');

(configured ? describe : describe.skip)('ProductsService PostgreSQL integration', () => {
  let db: DataSource;
  let service: ProductsService;
  let product: Product;
  let referencedBoxProduct: Product;
  let unreferencedBoxProduct: Product;
  let category: Category;
  let grandma: Grandma;
  let otherGrandma: Grandma;
  let plans: SubscriptionPlansService;

  beforeAll(async () => {
    db = new DataSource({ ...createDataSourceOptions(), entities: [Category, Season, Grandma, Recipe, VoiceMessage, Product, ProductImage, Box, BoxItem, SubscriptionPlan] });
    await db.initialize();
    category = await db.getRepository(Category).save({ name: `products-test-${Date.now()}-${process.pid}`, status: 'active', allows_shipping: true });
    grandma = await db.getRepository(Grandma).save({ name: 'اختبار', status: 'active' });
    otherGrandma = await db.getRepository(Grandma).save({ name: `Grandma ${randomUUID()}`, status: 'active' });
    product = await db.getRepository(Product).save({ name: 'اختبار منتج', grandma_id: grandma.id, category_id: category.id, price: '5.00', sale_unit: 'قطعة', status: 'active', fulfillment_type: 'ready', stock: '1', allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false });
    service = new ProductsService(
      db.getRepository(Product), db, new CategoryService(db.getRepository(Category), db),
      new GrandmasService(db.getRepository(Grandma), db.getRepository(Recipe), db.getRepository(VoiceMessage), db),
      new SeasonService(db.getRepository(Season), db), { today: () => '2026-12-01' }, new PlanBoxReferenceService(),
    );
    plans = new SubscriptionPlansService(db.getRepository(SubscriptionPlan), db, service);
    const boxes = db.getRepository(Product);
    referencedBoxProduct = await boxes.save({ name: 'Referenced box', grandma_id: grandma.id, category_id: category.id, price: '10.00', sale_unit: 'box', status: 'active', fulfillment_type: 'ready', stock: '1', allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false });
    await db.getRepository(Box).save({ product_id: referencedBoxProduct.id, voice_message_id: null });
    await db.getRepository(BoxItem).save({ box_id: referencedBoxProduct.id, product_id: null, item_name: 'Contents', quantity: '1' });
    unreferencedBoxProduct = await boxes.save({ name: 'Unreferenced box', grandma_id: grandma.id, category_id: category.id, price: '11.00', sale_unit: 'box', status: 'active', fulfillment_type: 'ready', stock: '1', allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false });
    await db.getRepository(Box).save({ product_id: unreferencedBoxProduct.id, voice_message_id: null });
    await db.getRepository(BoxItem).save({ box_id: unreferencedBoxProduct.id, product_id: null, item_name: 'Contents', quantity: '1' });
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      for (const box of [referencedBoxProduct, unreferencedBoxProduct].filter((row): row is Product => Boolean(row))) {
        await db.getRepository(SubscriptionPlan).delete({ box_id: box.id });
        await db.getRepository(BoxItem).delete({ box_id: box.id });
        await db.getRepository(Box).delete({ product_id: box.id });
        await db.getRepository(Product).delete(box.id);
      }
      if (product) { await db.getRepository(ProductImage).delete({ product_id: product.id }); await db.getRepository(Product).delete(product.id); }
      if (grandma) await db.getRepository(Grandma).delete(grandma.id);
      if (otherGrandma) await db.getRepository(Grandma).delete(otherGrandma.id);
      if (category) await db.getRepository(Category).delete(category.id);
      await db.destroy();
    }
  });

  it('serializes catalog ids as strings in view() while keeping numeric money and stock', async () => {
    const image = await db.getRepository(ProductImage).save({
      product_id: referencedBoxProduct.id,
      image_url: 'https://example.com/catalog-id-view.png',
    });
    try {
      const view = await service.view(referencedBoxProduct.id);
      expect(view.id).toBe(String(referencedBoxProduct.id));
      expect(typeof view.id).toBe('string');
      expect(view.grandma).toEqual({ id: String(grandma.id), name: grandma.name });
      expect(view.category.id).toBe(String(category.id));
      expect(typeof view.category.id).toBe('string');
      expect(view.season).toBeNull();
      expect(view.images[0]).toEqual({
        id: String(image.id),
        image_url: image.image_url,
      });
      expect(typeof view.price).toBe('number');
      expect(typeof view.stock).toBe('number');
      expect(view.box?.voice_message_id).toBeNull();
      const [boxItem] = await db.getRepository(BoxItem).findBy({ box_id: referencedBoxProduct.id });
      expect(view.box?.items[0]).toEqual({
        id: String(boxItem.id),
        product_id: null,
        item_name: boxItem.item_name,
        quantity: 1,
      });
    } finally {
      await db.getRepository(ProductImage).delete({ id: image.id });
    }
  });

  it('rolls back an image write if the activity writer fails', async () => {
    await expect(service.addImage(product.id, 'https://example.com/image.png', async () => { throw new Error('audit failed'); })).rejects.toThrow('audit failed');
    expect(await db.getRepository(ProductImage).countBy({ product_id: product.id })).toBe(0);
    const image = await service.addImage(product.id, 'https://example.com/image.png', async () => {});
    await expect(service.deleteImage(product.id + 1000000, image.id, async () => {})).rejects.toMatchObject({ status: 404 });
    await service.deleteImage(product.id, image.id, async () => {});
    expect(await db.getRepository(ProductImage).countBy({ product_id: product.id })).toBe(0);
  });

  it('validates shipping and atomically replaces box contents', async () => {
    const input: ProductInput = { name: 'صندوق', grandma_id: grandma.id, category_id: category.id, price: 10, sale_unit: 'صندوق', status: 'active', fulfillment_type: 'ready', stock: 2, allow_scheduling: false, channels: { regular: true, shipping: true, event: false }, box: { items: [{ product_id: product.id, quantity: 1 }] } };
    await expect(service.save(input, async () => {})).rejects.toMatchObject({ status: 422 });
    input.channels.shipping = false;
    const freeTextShipping = await service.save({ ...input, name: 'ØµÙ†Ø¯ÙˆÙ‚ Ø´Ø­Ù† Ù…ÙˆÙ†Ø©', channels: { ...input.channels, shipping: true }, box: { items: [{ item_name: 'Ù…ÙˆÙ†Ø©', quantity: 1 }] } }, async () => {});
    expect(freeTextShipping.channel_shipping).toBe(true);
    await db.getRepository(BoxItem).delete({ box_id: freeTextShipping.id });
    await db.getRepository(Box).delete({ product_id: freeTextShipping.id });
    await db.getRepository(Product).delete(freeTextShipping.id);
    const saved = await service.save(input, async () => {});
    try {
      await expect(service.save({ ...input, name: 'تعديل', box: { items: [{ item_name: 'مونة', quantity: 2 }] } }, async () => { throw new Error('audit failed'); }, saved.id)).rejects.toThrow('audit failed');
      expect((await db.getRepository(Product).findOneByOrFail({ id: saved.id })).name).toBe('صندوق');
      expect((await db.getRepository(BoxItem).findBy({ box_id: saved.id }))[0].product_id).toBe(product.id);
      const updated = await service.save({ ...input, name: 'صندوق جديد', box: { items: [{ item_name: 'مونة', quantity: 2 }] } }, async () => {}, saved.id);
      expect(updated.name).toBe('صندوق جديد');
      const view = await service.view(saved.id);
      expect(view).toMatchObject({ is_box: true, availability: 'available', channels: { shipping: false }, box: { items: [{ item_name: 'مونة', quantity: 2 }] } });
      expect((await db.getRepository(BoxItem).findBy({ box_id: saved.id }))).toHaveLength(1);
    } finally {
      await db.getRepository(BoxItem).delete({ box_id: saved.id });
      await db.getRepository(Box).delete({ product_id: saved.id });
      await db.getRepository(Product).delete(saved.id);
    }
  });

  it('refuses category shipping and a box voice owned by another grandma', async () => {
    const input: ProductInput = { name: 'صندوق شحن', grandma_id: grandma.id, category_id: category.id, price: 10, sale_unit: 'صندوق', status: 'active', fulfillment_type: 'ready', stock: 1, allow_scheduling: false, channels: { regular: true, shipping: true, event: false } };
    await db.getRepository(Category).update({ id: category.id }, { allows_shipping: false });
    await expect(service.save(input, async () => {})).rejects.toMatchObject({ status: 422 });
    input.channels.shipping = false;
    const otherGrandma = await db.getRepository(Grandma).save({ name: 'جدة ثانية', status: 'active' });
    const voice = await db.getRepository(VoiceMessage).save({ uuid: randomUUID(), grandma_id: otherGrandma.id, audio_url: 'https://example.test/a.mp3', status: 'active' });
    input.box = { voice_message_id: voice.id, items: [{ item_name: 'مونة', quantity: 1 }] };
    await expect(service.save(input, async () => {})).rejects.toMatchObject({ status: 422 });
    expect(await db.getRepository(Product).countBy({ name: 'صندوق شحن' })).toBe(0);
    await db.getRepository(VoiceMessage).delete(voice.id);
    await db.getRepository(Grandma).delete(otherGrandma.id);
    await db.getRepository(Category).update({ id: category.id }, { allows_shipping: true });
  });

  it('rejects Grandma reassignment for a plan box but permits other edits', async () => {
    const plan = await plans.save({
      grandma_id: grandma.id, box_id: referencedBoxProduct.id, plan_type: 'weekly', name: 'Referenced plan',
      price: 12, duration_days: 7, deliveries_count: 1, availability_status: 'active',
    }, async () => {});
    const input: ProductInput = {
      grandma_id: otherGrandma.id, category_id: category.id, name: referencedBoxProduct.name, price: 10,
      sale_unit: 'box', status: 'active', fulfillment_type: 'ready', stock: 1, allow_scheduling: false,
      channels: { regular: true, shipping: false, event: false },
      box: { items: [{ item_name: 'Contents', quantity: 1 }] },
    };
    await expect(service.save(input, async () => {}, referencedBoxProduct.id)).rejects.toMatchObject({ status: 422 });

    const edited = await service.save({ ...input, grandma_id: grandma.id, name: 'Renamed referenced box' }, async () => {}, referencedBoxProduct.id);
    expect(edited).toMatchObject({ id: referencedBoxProduct.id, grandma_id: grandma.id, name: 'Renamed referenced box' });
    expect(await db.getRepository(SubscriptionPlan).findOneByOrFail({ id: plan.id })).toMatchObject({ grandma_id: grandma.id, box_id: referencedBoxProduct.id });
  });

  it('allows Grandma reassignment for a box with no subscription plan', async () => {
    const input: ProductInput = {
      grandma_id: otherGrandma.id, category_id: category.id, name: 'Reassigned box', price: 11,
      sale_unit: 'box', status: 'active', fulfillment_type: 'ready', stock: 1, allow_scheduling: false,
      channels: { regular: true, shipping: false, event: false },
      box: { items: [{ item_name: 'Contents', quantity: 1 }] },
    };

    const updated = await service.save(input, async () => {}, unreferencedBoxProduct.id);

    expect(updated).toMatchObject({ id: unreferencedBoxProduct.id, grandma_id: otherGrandma.id, name: 'Reassigned box' });
    expect(await db.getRepository(SubscriptionPlan).existsBy({ box_id: unreferencedBoxProduct.id })).toBe(false);
  });

  it('serializes a concurrent plan creation and box Grandma reassignment', async () => {
    const suffix = randomUUID();
    const raceBox = await db.getRepository(Product).save({
      name: `Race box ${suffix}`, grandma_id: grandma.id, category_id: category.id, price: '13.00', sale_unit: 'box',
      status: 'active', fulfillment_type: 'ready', stock: '1', allow_scheduling: false,
      channel_regular: true, channel_shipping: false, channel_event: false,
    });
    await db.getRepository(Box).save({ product_id: raceBox.id, voice_message_id: null });
    await db.getRepository(BoxItem).save({ box_id: raceBox.id, product_id: null, item_name: 'Contents', quantity: '1' });
    const productUpdate: ProductInput = {
      grandma_id: otherGrandma.id, category_id: category.id, name: raceBox.name, price: 13,
      sale_unit: 'box', status: 'active', fulfillment_type: 'ready', stock: 1, allow_scheduling: false,
      channels: { regular: true, shipping: false, event: false },
      box: { items: [{ item_name: 'Contents', quantity: 1 }] },
    };
    const planCreate = {
      grandma_id: grandma.id, box_id: raceBox.id, plan_type: 'weekly' as const, name: `Race plan ${suffix}`,
      price: 13, duration_days: 7, deliveries_count: 1, availability_status: 'active' as const,
    };

    try {
      const [updateResult, planResult] = await Promise.allSettled([
        service.save(productUpdate, async () => {}, raceBox.id),
        plans.save(planCreate, async () => {}),
      ]);
      const successes = [updateResult, planResult].filter((result) => result.status === 'fulfilled');
      expect(successes).toHaveLength(1);

      const savedBox = await db.getRepository(Product).findOneByOrFail({ id: raceBox.id });
      const savedPlan = await db.getRepository(SubscriptionPlan).findOneBy({ box_id: raceBox.id });
      if (savedPlan) expect(savedBox.grandma_id).toBe(grandma.id);
      else expect(savedBox.grandma_id).toBe(otherGrandma.id);
    } finally {
      await db.getRepository(SubscriptionPlan).delete({ box_id: raceBox.id });
      await db.getRepository(BoxItem).delete({ box_id: raceBox.id });
      await db.getRepository(Box).delete({ product_id: raceBox.id });
      await db.getRepository(Product).delete(raceBox.id);
    }
  });
});
