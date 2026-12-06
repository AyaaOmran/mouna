import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryFailedError } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { CreateCategoriesAndSeasons1795980000000 } from '../project/src/database/migrations/1795980000000-CreateCategoriesAndSeasons.js';
import { CreateGrandmas1796000372334 } from '../project/src/database/migrations/1796000372334-CreateGrandmas.js';
import { CreateProductsAndBoxes1796001000000 } from '../project/src/database/migrations/1796001000000-CreateProductsAndBoxes.js';
import { FixProductLeadTimeCheck1796001000001 } from '../project/src/database/migrations/1796001000001-FixProductLeadTimeCheck.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { BoxItem } from '../project/src/modules/catalog/entities/box-item.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { ProductImage } from '../project/src/modules/catalog/entities/product-image.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Recipe } from '../project/src/modules/grandmas/entities/recipe.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('A configured test database is required');
}

const describeDatabase = configured ? describe : describe.skip;

function migrationFileExists(fragment: string): boolean {
  const directory = path.resolve(process.cwd(), 'src/database/migrations');
  return readdirSync(directory).some((name) => name.includes(fragment));
}

const CATALOG_TABLES = [
  'categories',
  'seasons',
  'grandmas',
  'recipes',
  'voice_messages',
  'products',
  'product_images',
  'boxes',
  'box_items',
] as const;

function baseProduct(overrides: {
  grandma_id: number;
  category_id: number;
  season_id?: number | null;
}) {
  return {
    name: `catalog-db-product-${Date.now()}-${process.pid}`,
    price: '10.00',
    sale_unit: 'قطعة',
    status: 'active' as const,
    fulfillment_type: 'ready' as const,
    stock: '5',
    allow_scheduling: false,
    channel_regular: true,
    channel_shipping: false,
    channel_event: false,
    season_id: null as number | null,
    ...overrides,
  };
}

describeDatabase('Catalog database layer', () => {
  let db: DataSource;
  let category: Category;
  let season: Season;
  let grandma: Grandma;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        Category,
        Season,
        Grandma,
        Recipe,
        VoiceMessage,
        Product,
        ProductImage,
        Box,
        BoxItem,
      ],
    });
    await db.initialize();

    const [{ current_database: databaseName }] = await db.query<{ current_database: string }[]>(
      `SELECT current_database() AS current_database`,
    );
    expect(databaseName).toBe(process.env.DB_DATABASE);
    expect(databaseName).toMatch(/_test$/);

    category = await db.getRepository(Category).save({
      name: `catalog-db-cat-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: true,
    });
    season = await db.getRepository(Season).save({
      name: 'موسم اختبار الكتالوج',
      start_date: '2026-01-01',
      end_date: '2026-03-31',
    });
    grandma = await db.getRepository(Grandma).save({
      name: 'جدّة اختبار الكتالوج',
      status: 'active',
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    const products = await db.getRepository(Product).findBy({ grandma_id: grandma.id });
    for (const product of products) {
      await db.getRepository(BoxItem).delete({ box_id: product.id });
      await db.getRepository(Box).delete({ product_id: product.id });
      await db.getRepository(ProductImage).delete({ product_id: product.id });
    }
    await db.getRepository(Product).delete({ grandma_id: grandma.id });
    await db.getRepository(VoiceMessage).delete({ grandma_id: grandma.id });
    await db.getRepository(Recipe).delete({ grandma_id: grandma.id });
    await db.getRepository(Grandma).delete(grandma.id);
    await db.getRepository(Season).delete(season.id);
    await db.getRepository(Category).delete(category.id);
    await db.destroy();
  });

  it('discovers the catalog migration files in the migrations directory', () => {
    expect(migrationFileExists('1795980000000-CreateCategoriesAndSeasons')).toBe(true);
    expect(migrationFileExists('1796000372334-CreateGrandmas')).toBe(true);
    expect(migrationFileExists('1796001000000-CreateProductsAndBoxes')).toBe(true);
    expect(migrationFileExists('1796001000001-FixProductLeadTimeCheck')).toBe(true);
    const migrations = dataSource.options.migrations as string[];
    expect(migrations.join('/')).toMatch(/migrations[/\\]\*\.ts$/);
    expect(new CreateCategoriesAndSeasons1795980000000().name).toBe(
      'CreateCategoriesAndSeasons1795980000000',
    );
    expect(new CreateGrandmas1796000372334().name).toBe('CreateGrandmas1796000372334');
    expect(new CreateProductsAndBoxes1796001000000().name).toBe(
      'CreateProductsAndBoxes1796001000000',
    );
    expect(new FixProductLeadTimeCheck1796001000001().name).toBe(
      'FixProductLeadTimeCheck1796001000001',
    );
  });

  it('exposes all nine catalog tables after migration', async () => {
    for (const table of CATALOG_TABLES) {
      expect(
        (
          await db.query<{ exists: boolean }[]>(
            `SELECT to_regclass($1) IS NOT NULL AS exists`,
            [`public.${table}`],
          )
        )[0]?.exists,
      ).toBe(true);
    }
  });

  it('exposes categories columns, enum type, primary key, and unique name constraint', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'categories'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'name',
      'status',
      'allows_shipping',
      'created_at',
      'updated_at',
      'system_key',
    ]);

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace AND typname = 'category_status'`,
    );
    expect(enums.map((row) => row.typname)).toEqual(['category_status']);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.categories'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_categories']);

    const uniques = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.categories'::regclass AND contype = 'u'`,
    );
    expect(uniques.map((row) => row.conname)).toEqual(['UQ_categories_name']);
  });

  it('rejects duplicate category names at the database layer', async () => {
    await expect(
      db.getRepository(Category).save({
        name: category.name,
        status: 'active',
        allows_shipping: false,
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('exposes seasons columns, primary key, and chk_season_dates', async () => {
    const columns = await db.query<{ column_name: string; data_type: string }[]>(
      `SELECT column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'seasons'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'name',
      'start_date',
      'end_date',
      'created_at',
      'updated_at',
    ]);
    expect(columns.find((row) => row.column_name === 'start_date')?.data_type).toBe('date');
    expect(columns.find((row) => row.column_name === 'end_date')?.data_type).toBe('date');

    const checks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.seasons'::regclass AND contype = 'c'`,
    );
    expect(checks.map((row) => row.conname)).toEqual(['chk_season_dates']);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.seasons'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_seasons']);
  });

  it('rejects a season whose end_date is before start_date', async () => {
    await expect(
      db.getRepository(Season).save({
        name: 'موسم خاطئ',
        start_date: '2026-06-01',
        end_date: '2026-05-01',
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('exposes grandmas columns, enum type, primary key, and partial unique index', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'grandmas'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'name',
      'image_url',
      'story',
      'bio',
      'admin_phone',
      'order_hours_from',
      'order_hours_to',
      'status',
      'is_grandma_of_month',
      'created_at',
      'updated_at',
    ]);

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace AND typname = 'grandma_status'`,
    );
    expect(enums.map((row) => row.typname)).toEqual(['grandma_status']);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.grandmas'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_grandmas']);

    const indexes = await db.query<{ indexname: string; indexdef: string }[]>(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'grandmas' AND indexname = 'uq_grandma_of_month'`,
    );
    expect(indexes).toHaveLength(1);
    expect(indexes[0]?.indexdef).toMatch(/UNIQUE/i);
    expect(indexes[0]?.indexdef).toMatch(/is_grandma_of_month = true/i);
  });

  it('allows only one grandma with is_grandma_of_month true', async () => {
    const first = await db.getRepository(Grandma).save({
      name: 'جدة الشهر الأولى',
      status: 'active',
      is_grandma_of_month: true,
    });
    await expect(
      db.getRepository(Grandma).save({
        name: 'جدة الشهر الثانية',
        status: 'active',
        is_grandma_of_month: true,
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await db.getRepository(Grandma).delete(first.id);
  });

  it('exposes recipes columns, primary key, and FK_recipes_grandma', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'recipes'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'grandma_id',
      'title',
      'content',
      'created_at',
      'updated_at',
    ]);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.recipes'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_recipes']);

    const foreignKeys = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.recipes'::regclass AND contype = 'f'`,
    );
    expect(foreignKeys.map((row) => row.conname)).toEqual(['FK_recipes_grandma']);
  });

  it('rejects a recipe referencing a nonexistent grandma', async () => {
    await expect(
      db.getRepository(Recipe).save({
        grandma_id: grandma.id + 9_000_000,
        title: 'وصفة يتيمة',
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('exposes voice_messages columns, enum type, primary key, uuid unique, and grandma FK', async () => {
    const columns = await db.query<
      { column_name: string; data_type: string; is_nullable: string }[]
    >(
      `SELECT column_name, data_type, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'voice_messages'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'uuid',
      'grandma_id',
      'audio_url',
      'title',
      'status',
      'created_at',
      'updated_at',
    ]);
    expect(columns.find((row) => row.column_name === 'uuid')).toMatchObject({
      data_type: 'uuid',
      is_nullable: 'NO',
    });

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace AND typname = 'voice_message_status'`,
    );
    expect(enums.map((row) => row.typname)).toEqual(['voice_message_status']);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.voice_messages'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_voice_messages']);

    const uniques = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.voice_messages'::regclass AND contype = 'u'`,
    );
    expect(uniques.map((row) => row.conname)).toEqual(['UQ_voice_messages_uuid']);

    const foreignKeys = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.voice_messages'::regclass AND contype = 'f'`,
    );
    expect(foreignKeys.map((row) => row.conname)).toEqual(['FK_voice_messages_grandma']);
  });

  it('rejects duplicate voice message uuids and invalid grandma references', async () => {
    const uuid = randomUUID();
    const voice = await db.getRepository(VoiceMessage).save({
      uuid,
      grandma_id: grandma.id,
      audio_url: 'https://example.test/catalog-voice.mp3',
      status: 'active',
    });
    await expect(
      db.getRepository(VoiceMessage).save({
        uuid,
        grandma_id: grandma.id,
        audio_url: 'https://example.test/catalog-voice-dup.mp3',
        status: 'active',
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      db.getRepository(VoiceMessage).save({
        uuid: randomUUID(),
        grandma_id: grandma.id + 9_000_000,
        audio_url: 'https://example.test/catalog-voice-orphan.mp3',
        status: 'active',
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await db.getRepository(VoiceMessage).delete(voice.id);
  });

  it('exposes products columns, enum types, index, foreign keys, and chk_product_made_to_order', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'products'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'grandma_id',
      'category_id',
      'season_id',
      'name',
      'description',
      'price',
      'sale_unit',
      'storage_method',
      'status',
      'fulfillment_type',
      'lead_time_days',
      'stock',
      'allow_scheduling',
      'channel_regular',
      'channel_shipping',
      'channel_event',
      'created_at',
      'updated_at',
    ]);

    const enums = await db.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type
       WHERE typnamespace = 'public'::regnamespace
         AND typname IN ('product_status', 'fulfillment_type')
       ORDER BY typname`,
    );
    expect(enums.map((row) => row.typname)).toEqual(['fulfillment_type', 'product_status']);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.products'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_products']);

    const foreignKeys = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.products'::regclass AND contype = 'f'
       ORDER BY conname`,
    );
    expect(foreignKeys.map((row) => row.conname)).toEqual([
      'FK_products_category',
      'FK_products_grandma',
      'FK_products_season',
    ]);

    const checks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.products'::regclass AND contype = 'c'`,
    );
    expect(checks.map((row) => row.conname)).toEqual(['chk_product_made_to_order']);

    const indexes = await db.query<{ indexname: string }[]>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'products'
         AND indexname = 'idx_products_grandma_category_status'`,
    );
    expect(indexes.map((row) => row.indexname)).toEqual(['idx_products_grandma_category_status']);
  });

  it('rejects invalid product foreign keys', async () => {
    const repo = db.getRepository(Product);
    const base = baseProduct({ grandma_id: grandma.id, category_id: category.id });
    await expect(
      repo.save({ ...base, grandma_id: grandma.id + 9_000_000 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, category_id: category.id + 9_000_000 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, season_id: season.id + 9_000_000 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('enforces chk_product_made_to_order after the lead-time fix migration', async () => {
    const repo = db.getRepository(Product);
    const base = {
      ...baseProduct({ grandma_id: grandma.id, category_id: category.id }),
      fulfillment_type: 'made_to_order' as const,
      stock: null,
    };
    await expect(
      repo.save({ ...base, lead_time_days: null, allow_scheduling: true }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, lead_time_days: 0, allow_scheduling: true }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      repo.save({ ...base, lead_time_days: 3, allow_scheduling: false }),
    ).rejects.toBeInstanceOf(QueryFailedError);

    const valid = await repo.save({
      ...base,
      lead_time_days: 3,
      allow_scheduling: true,
    });
    expect(valid.lead_time_days).toBe(3);
    await repo.delete(valid.id);
  });

  it('exposes product_images columns, primary key, and FK_product_images_product', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'product_images'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual(['id', 'product_id', 'image_url']);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.product_images'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_product_images']);

    const foreignKeys = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.product_images'::regclass AND contype = 'f'`,
    );
    expect(foreignKeys.map((row) => row.conname)).toEqual(['FK_product_images_product']);
  });

  it('rejects a product image referencing a nonexistent product', async () => {
    await expect(
      db.getRepository(ProductImage).save({
        product_id: 9_000_001,
        image_url: 'https://example.test/missing-product.png',
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('exposes boxes columns, product primary key, and product and voice foreign keys', async () => {
    const columns = await db.query<{ column_name: string; is_nullable: string }[]>(
      `SELECT column_name, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'boxes'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual(['product_id', 'voice_message_id']);
    expect(columns.find((row) => row.column_name === 'voice_message_id')?.is_nullable).toBe('YES');

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.boxes'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_boxes']);

    const foreignKeys = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.boxes'::regclass AND contype = 'f'
       ORDER BY conname`,
    );
    expect(foreignKeys.map((row) => row.conname)).toEqual([
      'FK_boxes_product',
      'FK_boxes_voice_message',
    ]);
  });

  it('persists a box with optional voice message and rejects invalid references', async () => {
    const product = await db.getRepository(Product).save(
      baseProduct({ grandma_id: grandma.id, category_id: category.id, name: 'صندوق اختبار' }),
    );
    const withoutVoice = await db.getRepository(Box).save({ product_id: product.id });
    expect(withoutVoice.voice_message_id).toBeNull();

    const voice = await db.getRepository(VoiceMessage).save({
      uuid: randomUUID(),
      grandma_id: grandma.id,
      audio_url: 'https://example.test/box-voice.mp3',
      status: 'active',
    });
    const withVoice = await db
      .getRepository(Box)
      .save({ product_id: product.id, voice_message_id: voice.id });
    expect(withVoice.voice_message_id).toBe(voice.id);

    await expect(
      db.getRepository(Box).save({ product_id: product.id + 9_000_000 }),
    ).rejects.toBeInstanceOf(QueryFailedError);
    await expect(
      db
        .getRepository(Box)
        .save({ product_id: product.id, voice_message_id: voice.id + 9_000_000 }),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await db.getRepository(Box).delete({ product_id: product.id });
    await db.getRepository(VoiceMessage).delete(voice.id);
    await db.getRepository(Product).delete(product.id);
  });

  it('exposes box_items columns, checks, primary key, and foreign keys', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'box_items'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'box_id',
      'product_id',
      'item_name',
      'quantity',
    ]);

    const checks = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.box_items'::regclass AND contype = 'c'
       ORDER BY conname`,
    );
    expect(checks.map((row) => row.conname)).toEqual([
      'chk_box_item_quantity',
      'chk_box_item_reference',
    ]);

    const pk = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.box_items'::regclass AND contype = 'p'`,
    );
    expect(pk.map((row) => row.conname)).toEqual(['PK_box_items']);

    const foreignKeys = await db.query<{ conname: string }[]>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.box_items'::regclass AND contype = 'f'
       ORDER BY conname`,
    );
    expect(foreignKeys.map((row) => row.conname)).toEqual([
      'FK_box_items_box',
      'FK_box_items_product',
    ]);
  });

  it('enforces box item reference and positive quantity checks', async () => {
    const boxProduct = await db.getRepository(Product).save(
      baseProduct({ grandma_id: grandma.id, category_id: category.id, name: 'صندوق عناصر' }),
    );
    await db.getRepository(Box).save({ product_id: boxProduct.id });

    await expect(
      db.query(
        `INSERT INTO box_items (box_id, product_id, item_name, quantity)
         VALUES ($1, NULL, NULL, 1)`,
        [boxProduct.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      db.query(
        `INSERT INTO box_items (box_id, product_id, item_name, quantity)
         VALUES ($1, NULL, 'مونة', 0)`,
        [boxProduct.id],
      ),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await db.getRepository(Box).delete({ product_id: boxProduct.id });
    await db.getRepository(Product).delete(boxProduct.id);
  });

  it('blocks deleting catalog parents referenced by child rows', async () => {
    const recipe = await db.getRepository(Recipe).save({
      grandma_id: grandma.id,
      title: 'وصفة محمية',
    });
    const voice = await db.getRepository(VoiceMessage).save({
      uuid: randomUUID(),
      grandma_id: grandma.id,
      audio_url: 'https://example.test/protected-voice.mp3',
      status: 'active',
    });
    const product = await db.getRepository(Product).save(
      baseProduct({
        grandma_id: grandma.id,
        category_id: category.id,
        season_id: season.id,
      }),
    );
    const image = await db.getRepository(ProductImage).save({
      product_id: product.id,
      image_url: 'https://example.test/protected.png',
    });
    const box = await db.getRepository(Box).save({
      product_id: product.id,
      voice_message_id: voice.id,
    });
    const item = await db.getRepository(BoxItem).save({
      box_id: box.product_id,
      item_name: 'مونة',
      quantity: '1',
    });

    await expect(db.getRepository(Grandma).delete(grandma.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(Category).delete(category.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(Season).delete(season.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(ProductImage).delete(image.id)).resolves.not.toThrow();
    await expect(db.getRepository(Product).delete(product.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(Box).delete({ product_id: product.id })).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    await expect(db.getRepository(VoiceMessage).delete(voice.id)).rejects.toBeInstanceOf(
      QueryFailedError,
    );

    await db.getRepository(BoxItem).delete(item.id);
    await db.getRepository(Box).delete({ product_id: product.id });
    await db.getRepository(VoiceMessage).delete(voice.id);
    await db.getRepository(Product).delete(product.id);
    await db.getRepository(Recipe).delete(recipe.id);
  });
});
