import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type SelectQueryBuilder } from 'typeorm';
import { Review } from './entities/review.entity.js';
import type { Product } from '../catalog/entities/product.entity.js';
import { toReviewResponse } from './review-response.js';

@Injectable()
export class ProductRatingsService {
  constructor(@InjectRepository(Review) private readonly reviews: Repository<Review>) {}

  async reviewsForOrderItems(itemIds: number[]) {
    if (itemIds.length === 0) return new Map<number, ReturnType<typeof toReviewResponse>>();

    const rows = await this.reviews.findBy({ order_item_id: In(itemIds) });
    return new Map(rows.map((review) => [review.order_item_id, toReviewResponse(review)]));
  }

  addRatingSort(query: SelectQueryBuilder<Product>): void {
    const ratings = this.reviews.createQueryBuilder('review')
      .select('AVG(review.rating)')
      .where('review.product_id = product.id');
    query.addSelect(`(${ratings.getQuery()})`, 'product_rating_sort')
      .orderBy('product_rating_sort', 'DESC', 'NULLS LAST');
  }

  async ratingsFor(ids: number[]): Promise<Map<number, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.reviews.createQueryBuilder('review')
      .select('review.product_id', 'product_id')
      .addSelect('AVG(review.rating)', 'average')
      .where({ product_id: In(ids) })
      .groupBy('review.product_id')
      .getRawMany<{ product_id: number; average: string }>();
    return new Map(rows.map((row) => [row.product_id, Number(row.average)]));
  }
}
