import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Product } from '../catalog/entities/product.entity.js';
import { ProductLeadTimeResolver } from './product-lead-time.resolver.js';

describe('ProductLeadTimeResolver', () => {
  let resolver: ProductLeadTimeResolver;
  let getRawMany: ReturnType<typeof vi.fn>;
  let where: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getRawMany = vi.fn();
    where = vi.fn().mockReturnThis();
    const queryBuilder = {
      select: vi.fn().mockReturnThis(),
      where,
      getRawMany,
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductLeadTimeResolver,
        {
          provide: getRepositoryToken(Product),
          useValue: {
            createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
          },
        },
      ],
    }).compile();

    resolver = module.get(ProductLeadTimeResolver);
  });

  it('returns 0 when product_ids is omitted', async () => {
    await expect(resolver.resolveMaxLeadTimeDays()).resolves.toBe(0);
    expect(where).not.toHaveBeenCalled();
  });

  it('returns 0 when product_ids contains only invalid values', async () => {
    await expect(
      resolver.resolveMaxLeadTimeDays(['abc', '0', '-1', 'x9', '']),
    ).resolves.toBe(0);
    expect(where).not.toHaveBeenCalled();
  });

  it('deduplicates product ids before querying', async () => {
    getRawMany.mockResolvedValue([{ lead_time_days: 2 }]);

    await expect(resolver.resolveMaxLeadTimeDays(['3', '3', '2'])).resolves.toBe(2);
    expect(where).toHaveBeenCalledWith('product.id IN (:...ids)', { ids: [3, 2] });
  });

  it('treats missing product rows as zero lead time', async () => {
    getRawMany.mockResolvedValue([{ lead_time_days: 2 }]);

    await expect(resolver.resolveMaxLeadTimeDays(['1', '999'])).resolves.toBe(2);
    expect(where).toHaveBeenCalledWith('product.id IN (:...ids)', { ids: [1, 999] });
  });

  it('treats null lead_time_days as zero', async () => {
    getRawMany.mockResolvedValue([
      { lead_time_days: null },
      { lead_time_days: 2 },
    ]);

    await expect(resolver.resolveMaxLeadTimeDays(['1', '2'])).resolves.toBe(2);
  });

  it('returns the maximum lead_time_days among found products', async () => {
    getRawMany.mockResolvedValue([
      { lead_time_days: null },
      { lead_time_days: 5 },
      { lead_time_days: 2 },
    ]);

    await expect(resolver.resolveMaxLeadTimeDays(['1', '2', '3'])).resolves.toBe(5);
  });

  it('returns the max across mixed lead times without filtering by product status', async () => {
    getRawMany.mockResolvedValue([
      { lead_time_days: 8 },
      { lead_time_days: 3 },
    ]);

    await expect(resolver.resolveMaxLeadTimeDays(['10', '11'])).resolves.toBe(8);
  });
});