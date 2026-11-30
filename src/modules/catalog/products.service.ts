import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, type EntityManager } from 'typeorm';
import { Product } from './entities/product.entity.js';
import { ProductImage } from './entities/product-image.entity.js';
import { Box } from './entities/box.entity.js';
import { BoxItem } from './entities/box-item.entity.js';
import { ProductRulesService, type ProductFulfillmentInput } from './product-rules.service.js';
import { Category } from './entities/category.entity.js';
import { VoiceMessage } from '../grandmas/entities/voice-message.entity.js';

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
  ) {}

  async save(input: ProductInput, audit: ProductAudit, id?: number): Promise<Product> {
    new ProductRulesService().validate(input);
    if (id !== undefined) {
      const current = await this.get(id);
      if ((Number(current.price) !== input.price || Number(current.stock) !== input.stock) && input.fulfillment_type === 'ready') {
        throw new UnprocessableEntityException({ code: 'FIELD_PERMISSION_REQUIRED', message: 'تغيير السعر أو المخزون يتطلب صلاحية إضافية' });
      }
      if (current.status !== input.status) {
        throw new UnprocessableEntityException({ code: 'FIELD_PERMISSION_REQUIRED', message: 'تغيير حالة المنتج يتطلب صلاحية إضافية' });
      }
    }
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Product);
      const product = id === undefined ? repository.create() : await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!product) throw this.notFound();
      const category = await manager.getRepository(Category).findOneBy({ id: input.category_id });
      if (!category) throw this.notFound();
      if (input.channels.shipping && !category.allows_shipping) throw this.invalid();
      if (input.box) {
        if (!input.box.items.length) throw this.invalid();
        if (input.box.voice_message_id != null) {
          const voice = await manager.getRepository(VoiceMessage).findOneBy({ id: input.box.voice_message_id, grandma_id: input.grandma_id, status: 'active' });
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
    const { grandma, category, season, ...fields } = product;
    return {
      ...fields, price: Number(product.price), stock: product.stock == null ? null : Number(product.stock),
      grandma: { id: grandma.id, name: grandma.name },
      category: { id: category.id, name: category.name, status: category.status, allows_shipping: category.allows_shipping },
      season: season ? { id: season.id, name: season.name, start_date: season.start_date, end_date: season.end_date } : null,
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
    // TODO(shared): replace with the agreed pagination helper [PENDING-G3]
    const [data, total] = await query.orderBy('product.id', 'ASC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return { data, meta: { page, limit, total, total_pages: Math.ceil(total / limit) } };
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
    // TODO(shared): replace with the shared Arabic message catalog [PENDING-G4]
    return new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
  }

  private invalid(): UnprocessableEntityException {
    return new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'بيانات المنتج غير صالحة' });
  }
}
