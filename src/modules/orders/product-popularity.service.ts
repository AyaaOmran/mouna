import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type SelectQueryBuilder } from 'typeorm';
import { OrderItem } from './entities/order-item.entity.js';
import type { Product } from '../catalog/entities/product.entity.js';

@Injectable()
export class ProductPopularityService {
  constructor(@InjectRepository(OrderItem) private readonly items: Repository<OrderItem>) {}

  addPopularitySort(query: SelectQueryBuilder<Product>): void {
    const orders = this.items.createQueryBuilder('item')
      .innerJoin('item.order', 'order')
      .select('COUNT(DISTINCT "order".id)')
      .where('item.product_id = product.id')
      .andWhere('"order".order_type = :popularityType', { popularityType: 'regular' })
      .andWhere('"order".status = :popularityStatus', { popularityStatus: 'delivered' });
    query.addSelect(`(${orders.getQuery()})`, 'product_popularity_sort')
      .setParameters(orders.getParameters())
      .orderBy('product_popularity_sort', 'DESC');
  }
}
