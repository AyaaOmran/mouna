import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDataSourceOptions } from '../src/database/database.config.js';
import { Category } from '../src/modules/catalog/entities/category.entity.js';
import { Season } from '../src/modules/catalog/entities/season.entity.js';
import { Grandma } from '../src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../src/modules/grandmas/entities/voice-message.entity.js';
import { Product } from '../src/modules/catalog/entities/product.entity.js';
import { ProductImage } from '../src/modules/catalog/entities/product-image.entity.js';
import { Box } from '../src/modules/catalog/entities/box.entity.js';
import { BoxItem } from '../src/modules/catalog/entities/box-item.entity.js';
import { ProductsService, type ProductInput } from '../src/modules/catalog/products.service.js';
import { CategoryService } from '../src/modules/catalog/category.service.js';
import { GrandmasService } from '../src/modules/grandmas/grandmas.service.js';
import { Recipe } from '../src/modules/grandmas/entities/recipe.entity.js';
import { SeasonService } from '../src/modules/catalog/season.service.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test')) && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('A configured test database is required');

(configured ? describe : describe.skip)('ProductsService PostgreSQL integration', () => {
  let db: DataSource;
  let service: ProductsService;
  let product: Product;
  let category: Category;
  let grandma: Grandma;

  beforeAll(async () => {
    db = new DataSource({ ...createDataSourceOptions(), entities: [Category, Season, Grandma, Recipe, VoiceMessage, Product, ProductImage, Box, BoxItem] });
    await db.initialize();
    category = await db.getRepository(Category).save({ name: `products-test-${Date.now()}-${process.pid}`, status: 'active', allows_shipping: true });
    grandma = await db.getRepository(Grandma).save({ name: 'اختبار', status: 'active' });
    product = await db.getRepository(Product).save({ name: 'اختبار منتج', grandma_id: grandma.id, category_id: category.id, price: '5.00', sale_unit: 'قطعة', status: 'active', fulfillment_type: 'ready', stock: '1', allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false });
    service = new ProductsService(
      db.getRepository(Product), db, new CategoryService(db.getRepository(Category), db),
      new GrandmasService(db.getRepository(Grandma), db.getRepository(Recipe), db.getRepository(VoiceMessage), db),
      new SeasonService(db.getRepository(Season), db), { today: () => '2026-12-01' },
    );
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      if (product) { await db.getRepository(ProductImage).delete({ product_id: product.id }); await db.getRepository(Product).delete(product.id); }
      if (grandma) await db.getRepository(Grandma).delete(grandma.id);
      if (category) await db.getRepository(Category).delete(category.id);
      await db.destroy();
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
});
