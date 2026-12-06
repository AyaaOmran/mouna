import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from '../catalog/entities/product.entity.js';

@Injectable()
export class ProductLeadTimeResolver {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
  ) {}

  /**
   * Maximum `lead_time_days` among the requested catalog products (ADR-021).
   * Unknown or invalid ids contribute 0; an empty list yields 0.
   */
  async resolveMaxLeadTimeDays(
    productIds?: readonly string[],
  ): Promise<number> {
    if (!productIds?.length) {
      return 0;
    }
    const ids = [
      ...new Set(
        productIds
          .map((id) => Number.parseInt(id, 10))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];
    if (!ids.length) {
      return 0;
    }
    const rows = await this.products
      .createQueryBuilder('product')
      .select('product.lead_time_days', 'lead_time_days')
      .where('product.id IN (:...ids)', { ids })
      .getRawMany<{ lead_time_days: number | null }>();
    let max = 0;
    for (const row of rows) {
      const days = row.lead_time_days ?? 0;
      if (days > max) {
        max = days;
      }
    }
    return max;
  }
}