import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { Product } from './entities/product.entity.js';
import { ProductsService } from './products.service.js';

export interface PublicProductFilters {
  page: number;
  limit: number;
  channel?: 'regular' | 'shipping' | 'event';
  q?: string;
  category_id?: number;
  grandma_id?: number;
  season_id?: number;
  availability?: 'available' | 'made_to_order' | 'unavailable';
  is_box?: boolean;
  sort?: 'newest' | 'price_asc' | 'price_desc';
}

@Injectable()
export class PublicProductsService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly productViews: ProductsService,
  ) {}

  async list(filters: PublicProductFilters) {
    const query = this.products.createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .innerJoin('product.grandma', 'grandma')
      .where('product.status = :status', { status: 'active' })
      .andWhere('category.status = :categoryStatus', { categoryStatus: 'active' });
    const channel = filters.channel ?? 'regular';
    const channelColumns = {
      regular: 'product.channel_regular',
      shipping: 'product.channel_shipping',
      event: 'product.channel_event',
    } as const;
    query.andWhere(`${channelColumns[channel]} = :enabled`, { enabled: true });
    if (filters.q) {
      const search = `%${filters.q.replace(/[\\%_]/g, '\\$&')}%`;
      query.andWhere("(product.name ILIKE :search ESCAPE '\\' OR grandma.name ILIKE :search ESCAPE '\\')", { search });
    }
    if (filters.category_id) query.andWhere('product.category_id = :categoryId', { categoryId: filters.category_id });
    if (filters.grandma_id) query.andWhere('product.grandma_id = :grandmaId', { grandmaId: filters.grandma_id });
    if (filters.season_id) query.andWhere('product.season_id = :seasonId', { seasonId: filters.season_id });
    if (filters.is_box !== undefined) {
      query.andWhere(`${filters.is_box ? 'EXISTS' : 'NOT EXISTS'} (SELECT 1 FROM boxes b WHERE b.product_id = product.id)`);
    }
    if (filters.availability === 'made_to_order') query.andWhere('product.fulfillment_type = :kind', { kind: 'made_to_order' });
    if (filters.availability === 'available') query.andWhere('product.fulfillment_type = :kind AND product.stock > 0', { kind: 'ready' });
    if (filters.availability === 'unavailable') query.andWhere('product.fulfillment_type = :kind AND product.stock <= 0', { kind: 'ready' });

    if (filters.sort === 'price_asc') query.orderBy('product.price', 'ASC');
    else if (filters.sort === 'price_desc') query.orderBy('product.price', 'DESC');
    else query.orderBy('product.created_at', 'DESC');
    query.addOrderBy('product.id', 'DESC');
    const [products, total] = await query.skip((filters.page - 1) * filters.limit).take(filters.limit).getManyAndCount();
    const data = await Promise.all(products.map((product) => this.publicView(product.id)));
    return pageResult(data, filters.page, filters.limit, total);
  }

  async detail(id: number) {
    const product = await this.products.findOneBy({ id, status: 'active' });
    if (!product) throw new NotFoundException('المنتج غير موجود');
    return this.publicView(id);
  }

  private async publicView(id: number) {
    const view = await this.productViews.view(id);
    const { allows_shipping: _allowsShipping, ...category } = view.category;
    return { ...view, category };
  }
}
