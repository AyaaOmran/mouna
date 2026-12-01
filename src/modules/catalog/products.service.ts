import { pageResult } from '../../common/pagination.js';
import { ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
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

  private notFound(): NotFoundException {
    return new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
  }

  private invalid(): UnprocessableEntityException {
    return new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'بيانات المنتج غير صالحة' });
  }
}
