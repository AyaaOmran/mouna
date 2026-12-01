import { pageResult } from '../../common/pagination.js';
import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, type EntityManager } from 'typeorm';
import { Product } from './entities/product.entity.js';
import { ProductImage } from './entities/product-image.entity.js';
import { Box } from './entities/box.entity.js';
import { BoxItem } from './entities/box-item.entity.js';
import { ProductRulesService, type ProductFulfillmentInput } from './product-rules.service.js';
import { CategoryService } from './category.service.js';
import { GrandmasService } from '../grandmas/grandmas.service.js';
import type { RequireFieldPermission } from '../identity/admin-field-permission.js';
import { SeasonService } from './season.service.js';
import { StoreDate } from '../../common/store-date.service.js';
import { PlanBoxReferenceService } from '../subscriptions/plan-box-reference.service.js';

export type ProductInput = ProductFulfillmentInput & {
  grandma_id: number; category_id: number; season_id?: number | null; name: string; description?: string | null;
  sale_unit: string; storage_method?: string | null; status: Product['status'];
  channels: { regular: boolean; shipping: boolean; event: boolean };
  box?: { voice_message_id?: number | null; items: Array<{ product_id?: number | null; item_name?: string | null; quantity: number }> } | null;
};

export type ProductAudit = (manager: EntityManager, entity: Product | ProductImage) => Promise<void>;

/** Product row snapshot for checkout (order transaction), not an HTTP response DTO. */
export type CheckoutProductSnapshot = {
  id: number;
  name: string;
  price: number;
  stock: number | null;
  status: Product['status'];
  fulfillment_type: Product['fulfillment_type'];
  lead_time_days: number | null;
  allow_scheduling: boolean;
  channel_regular: boolean;
  channel_shipping: boolean;
  channel_event: boolean;
  grandma_id: number;
  grandma_name: string;
  grandma_status: 'pending' | 'active' | 'unavailable';
  category_id: number;
  category_allows_shipping: boolean;
  is_box: boolean;
};

export type CheckoutStockLine = {
  productId: number;
  quantity: number;
};

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly dataSource: DataSource,
    private readonly categories: CategoryService,
    private readonly grandmas: GrandmasService,
    private readonly seasons: SeasonService,
    private readonly storeDate: StoreDate,
    private readonly planBoxes: PlanBoxReferenceService,
  ) {}

  async boxBelongsToGrandma(manager: EntityManager, boxId: number, grandmaId: number): Promise<boolean> {
    const product = await manager.getRepository(Product).createQueryBuilder('product')
      .innerJoin(Box, 'box', 'box.product_id = product.id')
      .where('product.id = :boxId AND product.grandma_id = :grandmaId', { boxId, grandmaId })
      .setLock('pessimistic_read', undefined, ['product'])
      .getOne();
    return product !== null;
  }

  async save(input: ProductInput, audit: ProductAudit, id?: number, requireFieldPermission?: RequireFieldPermission): Promise<Product> {
    new ProductRulesService().validate(input);
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Product);
      const product = id === undefined ? repository.create() : await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!product) throw this.notFound();
      const checkPermission = requireFieldPermission ?? (() => {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
      });
      if (id === undefined && requireFieldPermission) {
        await checkPermission(manager, 'products.manage_price_stock');
        if (input.status !== 'draft') await checkPermission(manager, 'products.manage_availability_publish');
      }
      if (id !== undefined) {
        const changesGrandma = product.grandma_id !== input.grandma_id;
        if ((changesGrandma || !input.box) && await this.planBoxes.isReferenced(manager, product.id)) {
          throw new UnprocessableEntityException({
            code: 'VALIDATION_ERROR',
            message: changesGrandma
              ? 'لا يمكن تغيير الجدة لأن الصندوق مرتبط بخطة اشتراك'
              : 'لا يمكن إزالة الصندوق لأنه مرتبط بخطة اشتراك',
          });
        }
        const currentStock = product.stock == null ? null : Number(product.stock);
        if (Number(product.price) !== input.price || currentStock !== (input.stock ?? null)) {
          await checkPermission(manager, 'products.manage_price_stock');
        }
        if (product.status !== input.status || product.fulfillment_type !== input.fulfillment_type ||
          product.lead_time_days !== (input.lead_time_days ?? null) || product.allow_scheduling !== input.allow_scheduling ||
          product.channel_regular !== input.channels.regular || product.channel_shipping !== input.channels.shipping ||
          product.channel_event !== input.channels.event) {
          await checkPermission(manager, 'products.manage_availability_publish');
        }
      }
      const category = await this.categories.findForProduct(manager, input.category_id);
      if (!category) throw this.notFound();
      if (input.channels.shipping && !category.allows_shipping) throw this.invalid();
      if (input.box) {
        if (!input.box.items.length) throw this.invalid();
        if (input.box.voice_message_id != null) {
          const voice = await this.grandmas.activeVoiceBelongsToGrandma(manager, input.box.voice_message_id, input.grandma_id);
          if (!voice) throw this.invalid();
        }
        for (const item of input.box.items) {
          if ((!item.product_id && !item.item_name?.trim()) || !Number.isFinite(item.quantity) || item.quantity <= 0) throw this.invalid();
          if (item.product_id != null) {
            const child = await repository.findOneBy({ id: item.product_id });
            if (!child) throw this.notFound();
            if (input.channels.shipping && !child.channel_shipping) throw this.invalid();
          }
        }
      }
      Object.assign(product, {
        grandma_id: input.grandma_id, category_id: input.category_id, season_id: input.season_id ?? null,
        name: input.name, description: input.description ?? null, price: input.price.toFixed(2), sale_unit: input.sale_unit,
        storage_method: input.storage_method ?? null, status: input.status, fulfillment_type: input.fulfillment_type,
        lead_time_days: input.lead_time_days ?? null, stock: input.stock == null ? null : String(input.stock), allow_scheduling: input.allow_scheduling,
        channel_regular: input.channels.regular, channel_shipping: input.channels.shipping, channel_event: input.channels.event,
      });
      const saved = await repository.save(product);
      const boxes = manager.getRepository(Box);
      const items = manager.getRepository(BoxItem);
      const existing = await boxes.findOneBy({ product_id: saved.id });
      if (existing) await items.delete({ box_id: saved.id });
      if (input.box) {
        await boxes.save(boxes.create({ product_id: saved.id, voice_message_id: input.box.voice_message_id ?? null }));
        await items.save(input.box.items.map((item) => items.create({ box_id: saved.id, product_id: item.product_id ?? null, item_name: item.item_name ?? null, quantity: String(item.quantity) })));
      } else if (existing) {
        await boxes.remove(existing);
      }
      await audit(manager, saved);
      return saved;
    });
  }

  async get(id: number): Promise<Product> {
    const product = await this.products.findOne({ where: { id }, relations: { grandma: true, category: true, season: true } });
    if (!product) throw this.notFound();
    return product;
  }

  async view(id: number) {
    const product = await this.get(id);
    const [images, box] = await Promise.all([
      this.dataSource.getRepository(ProductImage).find({ where: { product_id: id }, order: { id: 'ASC' } }),
      this.dataSource.getRepository(Box).findOneBy({ product_id: id }),
    ]);
    const items = box ? await this.dataSource.getRepository(BoxItem).find({ where: { box_id: id }, order: { id: 'ASC' } }) : [];
    const { grandma, category, season } = product;
    return {
      id: product.id, name: product.name, description: product.description,
      sale_unit: product.sale_unit, storage_method: product.storage_method,
      status: product.status, fulfillment_type: product.fulfillment_type, lead_time_days: product.lead_time_days,
      allow_scheduling: product.allow_scheduling, created_at: product.created_at, updated_at: product.updated_at,
      price: Number(product.price), stock: product.stock == null ? null : Number(product.stock),
      grandma: { id: grandma.id, name: grandma.name },
      category: { id: category.id, name: category.name, status: category.status, allows_shipping: category.allows_shipping },
      season: season ? {
        id: season.id, name: season.name, start_date: season.start_date, end_date: season.end_date,
        created_at: season.created_at, updated_at: season.updated_at,
        status: this.seasons.status(season, this.storeDate.today()),
      } : null,
      channels: { regular: product.channel_regular, shipping: product.channel_shipping, event: product.channel_event },
      availability: product.fulfillment_type === 'made_to_order' ? 'made_to_order' : Number(product.stock) > 0 ? 'available' : 'unavailable',
      images: images.map(({ id: imageId, image_url }) => ({ id: imageId, image_url })),
      is_box: Boolean(box),
      box: box ? { voice_message_id: box.voice_message_id, items: items.map(({ id: itemId, product_id, item_name, quantity }) => ({ id: itemId, product_id, item_name, quantity: Number(quantity) })) } : null,
    };
  }

  async list(page: number, limit: number, filters: { q?: string; status?: Product['status']; grandma_id?: number; category_id?: number; availability?: string; is_box?: boolean } = {}) {
    const query = this.products.createQueryBuilder('product');
    if (filters.q) query.andWhere("product.name ILIKE :name ESCAPE '\\'", { name: `%${filters.q.replace(/[\\%_]/g, '\\$&')}%` });
    if (filters.status) query.andWhere('product.status = :status', { status: filters.status });
    if (filters.grandma_id) query.andWhere('product.grandma_id = :grandmaId', { grandmaId: filters.grandma_id });
    if (filters.category_id) query.andWhere('product.category_id = :categoryId', { categoryId: filters.category_id });
    if (filters.is_box !== undefined) query.andWhere(`${filters.is_box ? 'EXISTS' : 'NOT EXISTS'} (SELECT 1 FROM boxes box WHERE box.product_id = product.id)`);
    if (filters.availability === 'made_to_order') query.andWhere('product.fulfillment_type = :madeToOrder', { madeToOrder: 'made_to_order' });
    if (filters.availability === 'available') query.andWhere('product.fulfillment_type = :ready AND product.stock > 0', { ready: 'ready' });
    if (filters.availability === 'unavailable') query.andWhere('product.fulfillment_type = :ready AND product.stock <= 0', { ready: 'ready' });
    const [data, total] = await query.orderBy('product.id', 'ASC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return pageResult(data, page, limit, total);
  }

  async addImage(productId: number, imageUrl: string, audit: ProductAudit): Promise<ProductImage> {
    return this.dataSource.transaction(async (manager) => {
      if (!await manager.getRepository(Product).existsBy({ id: productId })) throw this.notFound();
      const repository = manager.getRepository(ProductImage);
      const image = await repository.save(repository.create({ product_id: productId, image_url: imageUrl }));
      await audit(manager, image);
      return image;
    });
  }

  async deleteImage(productId: number, imageId: number, audit: ProductAudit): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(ProductImage);
      const image = await repository.findOneBy({ id: imageId, product_id: productId });
      if (!image) throw this.notFound();
      await audit(manager, image);
      await repository.remove(image);
    });
  }

  /**
   * Read-only product snapshots for checkout preview (no row locks, no writes).
   */
  async loadForCheckoutPreview(
    productIds: readonly number[],
  ): Promise<CheckoutProductSnapshot[]> {
    const sortedIds = [...new Set(productIds)].sort((a, b) => a - b);
    if (!sortedIds.length) {
      return [];
    }
    const products = await this.products.find({
      where: sortedIds.map((id) => ({ id })),
      relations: { grandma: true, category: true },
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    for (const id of sortedIds) {
      if (!byId.has(id)) {
        throw this.notFound();
      }
    }
    const boxRows = await this.dataSource.getRepository(Box).find({
      where: sortedIds.map((product_id) => ({ product_id })),
      select: { product_id: true },
    });
    const boxProductIds = new Set(boxRows.map((row) => row.product_id));
    return sortedIds.map((id) => {
      const product = byId.get(id)!;
      return this.toCheckoutSnapshot(product, boxProductIds.has(product.id));
    });
  }

  /**
   * Locks requested products in ascending id order inside the caller's transaction.
   * Throws when any id is missing; never skips silently.
   */
  async loadForCheckout(
    manager: EntityManager,
    productIds: readonly number[],
  ): Promise<CheckoutProductSnapshot[]> {
    const sortedIds = [...new Set(productIds)].sort((a, b) => a - b);
    if (!sortedIds.length) {
      return [];
    }
    const repository = manager.getRepository(Product);
    const products: Product[] = [];
    for (const id of sortedIds) {
      const product = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
        relations: { grandma: true, category: true },
      });
      if (!product) {
        throw this.notFound();
      }
      products.push(product);
    }
    const boxRows = await manager.getRepository(Box).find({
      where: sortedIds.map((product_id) => ({ product_id })),
      select: { product_id: true },
    });
    const boxProductIds = new Set(boxRows.map((row) => row.product_id));
    return products.map((product) =>
      this.toCheckoutSnapshot(product, boxProductIds.has(product.id)),
    );
  }

  private toCheckoutSnapshot(
    product: Product,
    isBox: boolean,
  ): CheckoutProductSnapshot {
    return {
      id: product.id,
      name: product.name,
      price: Number(product.price),
      stock: product.stock == null ? null : Number(product.stock),
      status: product.status,
      fulfillment_type: product.fulfillment_type,
      lead_time_days: product.lead_time_days,
      allow_scheduling: product.allow_scheduling,
      channel_regular: product.channel_regular,
      channel_shipping: product.channel_shipping,
      channel_event: product.channel_event,
      grandma_id: product.grandma_id,
      grandma_name: product.grandma.name,
      grandma_status: product.grandma.status,
      category_id: product.category_id,
      category_allows_shipping: product.category.allows_shipping,
      is_box: isBox,
    };
  }

  /**
   * Decrements ready-product and box stock inside the caller's transaction.
   * Made-to-order lines do not change stock.
   */
  async reserveStockForOrder(
    manager: EntityManager,
    lines: readonly CheckoutStockLine[],
  ): Promise<void> {
    await this.applyStockDelta(manager, lines, -1);
  }

  /**
   * Restores reserved quantities inside the caller's transaction.
   * Made-to-order lines do not change stock.
   */
  async restoreStockForOrder(
    manager: EntityManager,
    lines: readonly CheckoutStockLine[],
  ): Promise<void> {
    await this.applyStockDelta(manager, lines, 1);
  }

  private async applyStockDelta(
    manager: EntityManager,
    lines: readonly CheckoutStockLine[],
    direction: -1 | 1,
  ): Promise<void> {
    const totals = new Map<number, number>();
    for (const line of lines) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
        throw this.invalid();
      }
      totals.set(line.productId, (totals.get(line.productId) ?? 0) + line.quantity);
    }
    const sortedIds = [...totals.keys()].sort((a, b) => a - b);
    const repository = manager.getRepository(Product);
    for (const id of sortedIds) {
      const product = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!product) {
        throw this.notFound();
      }
      if (product.fulfillment_type === 'made_to_order') {
        continue;
      }
      const delta = totals.get(id)!;
      const current = product.stock == null ? 0 : Number(product.stock);
      const next = direction === -1 ? current - delta : current + delta;
      if (direction === -1 && next < 0) {
        throw new ConflictException({
          code: 'OUT_OF_STOCK',
          message: 'الكمية المطلوبة غير متوفرة في المخزون',
        });
      }
      const stockRef = product.stock ?? '0';
      product.stock = this.formatNumericQuantity(next, stockRef, String(delta));
      await repository.save(product);
    }
  }

  /** Persists a numeric quantity without JavaScript float noise (PostgreSQL `numeric`). */
  private formatNumericQuantity(value: number, ...referenceDecimals: string[]): string {
    const maxDp = Math.max(
      0,
      ...referenceDecimals.map((ref) => {
        const dot = ref.indexOf('.');
        return dot === -1 ? 0 : ref.length - dot - 1;
      }),
    );
    if (maxDp === 0) {
      return String(Math.round(value));
    }
    const factor = 10 ** maxDp;
    const rounded = Math.round(value * factor) / factor;
    const fixed = rounded.toFixed(maxDp);
    return fixed.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') || '0';
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
  }

  private invalid(): UnprocessableEntityException {
    return new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'بيانات المنتج غير صالحة' });
  }
}
