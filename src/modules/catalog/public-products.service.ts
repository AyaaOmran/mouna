import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { StoreDate } from '../../common/store-date.service.js';
import { Product } from './entities/product.entity.js';
import { ProductImage } from './entities/product-image.entity.js';
import { Box } from './entities/box.entity.js';
import { BoxItem } from './entities/box-item.entity.js';
import { SeasonService } from './season.service.js';
import { GrandmasService } from '../grandmas/grandmas.service.js';
import { VoicePageUrl } from '../grandmas/voice-page-url.js';
import { ProductRatingsService } from '../reviews/product-ratings.service.js';
import { ProductPopularityService } from '../orders/product-popularity.service.js';
import { mapPublicProductResponse } from './product-response.mapper.js';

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
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'most_ordered' | 'rating';
}

@Injectable()
export class PublicProductsService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(ProductImage) private readonly images: Repository<ProductImage>,
    @InjectRepository(Box) private readonly boxes: Repository<Box>,
    @InjectRepository(BoxItem) private readonly boxItems: Repository<BoxItem>,
    private readonly seasons: SeasonService,
    @Inject(StoreDate) private readonly storeDate: StoreDate,
    private readonly grandmas: GrandmasService,
    @Inject(VoicePageUrl) private readonly voiceUrls: VoicePageUrl,
    private readonly ratings: ProductRatingsService,
    private readonly popularity: ProductPopularityService,
  ) {}

  async list(filters: PublicProductFilters) {
    const query = this.products.createQueryBuilder('product')
      .innerJoinAndSelect('product.category', 'category')
      .innerJoinAndSelect('product.grandma', 'grandma')
      .leftJoinAndSelect('product.season', 'season')
      .where('product.status = :status', { status: 'active' })
      .andWhere('category.status = :categoryStatus', { categoryStatus: 'active' });
    const channel = filters.channel ?? 'regular';
    const channelColumns = {
      regular: 'product.channel_regular',
      shipping: 'product.channel_shipping',
      event: 'product.channel_event',
    } as const;
    query.andWhere(`${channelColumns[channel]} = :enabled`, { enabled: true });
    if (channel === 'shipping') query.andWhere('category.allows_shipping = :shippingAllowed', { shippingAllowed: true });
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

    if (filters.sort === 'rating') this.ratings.addRatingSort(query);
    else if (filters.sort === 'most_ordered') this.popularity.addPopularitySort(query);
    else if (filters.sort === 'price_asc') query.orderBy('product.price', 'ASC');
    else if (filters.sort === 'price_desc') query.orderBy('product.price', 'DESC');
    else query.orderBy('product.created_at', 'DESC');
    query.addOrderBy('product.id', 'DESC');
    const [products, total] = await query.skip((filters.page - 1) * filters.limit).take(filters.limit).getManyAndCount();
    const data = await this.publicViews(products);
    return pageResult(data, filters.page, filters.limit, total);
  }

  async detail(id: number) {
    const product = await this.products.findOne({
      where: { id, status: 'active', category: { status: 'active' } },
      relations: { category: true, grandma: true, season: true },
    });
    if (!product) throw new NotFoundException('المنتج غير موجود');
    const [view] = await this.publicViews([product]);
    return view;
  }

  private async publicViews(products: Product[]) {
    if (products.length === 0) return [];
    const ids = products.map(({ id }) => id);
    const [images, boxes, items, ratings] = await Promise.all([
      this.images.find({ where: { product_id: In(ids) }, order: { id: 'ASC' } }),
      this.boxes.find({ where: { product_id: In(ids) } }),
      this.boxItems.find({ where: { box_id: In(ids) }, order: { id: 'ASC' } }),
      this.ratings.ratingsFor(ids),
    ]);
    const voiceIds = boxes.flatMap((box) => box.voice_message_id === null ? [] : [box.voice_message_id]);
    const voices = await this.grandmas.findActiveVoicesByIds(voiceIds);
    const today = this.storeDate.today();
    return products.map((product) => {
      const box = boxes.find((entry) => entry.product_id === product.id) ?? null;
      const voiceEntity = box && voices.find((entry) => entry.id === box.voice_message_id);
      const season = product.season;
      const productImages = images.filter((image) => image.product_id === product.id);
      const productBoxItems = box
        ? items.filter((item) => item.box_id === product.id)
        : [];
      return mapPublicProductResponse({
        product,
        images: productImages,
        box,
        boxItems: productBoxItems,
        seasonStatus: season ? this.seasons.status(season, today) : null,
        ratingAvg: ratings.get(product.id) ?? null,
        voice: voiceEntity
          ? {
              uuid: voiceEntity.uuid,
              audio_url: voiceEntity.audio_url,
              public_url: this.voiceUrls.forUuid(voiceEntity.uuid),
              title: voiceEntity.title,
              grandma: { id: voiceEntity.grandma.id, name: voiceEntity.grandma.name },
            }
          : null,
      });
    });
  }
}
