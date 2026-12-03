import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { DeliveryAvailabilityQueryDto } from './delivery-availability-query.dto.js';

async function validateQuery(
  plain: Record<string, unknown>,
): Promise<DeliveryAvailabilityQueryDto> {
  const dto = plainToInstance(DeliveryAvailabilityQueryDto, plain);
  const errors = await validate(dto);
  expect(errors).toEqual([]);
  return dto;
}

describe('DeliveryAvailabilityQueryDto', () => {
  it('accepts an empty query', async () => {
    const dto = await validateQuery({});
    expect(dto.product_ids).toBeUndefined();
  });

  it('coerces a single product_ids value into an array', async () => {
    const dto = await validateQuery({ product_ids: '42' });
    expect(dto.product_ids).toEqual(['42']);
  });

  it('accepts multiple positive numeric product id strings including unknown ids', async () => {
    const dto = await validateQuery({
      product_ids: ['1', '42', '999999'],
    });
    expect(dto.product_ids).toEqual(['1', '42', '999999']);
  });

  it.each(['abc', '0', '-1', '', '12x', '1.5'])(
    'rejects invalid product_ids value %s',
    async (product_id) => {
      const dto = plainToInstance(DeliveryAvailabilityQueryDto, {
        product_ids: [product_id],
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'product_ids')).toBe(true);
    },
  );

  it('rejects more than fifty product ids', async () => {
    const dto = plainToInstance(DeliveryAvailabilityQueryDto, {
      product_ids: Array.from({ length: 51 }, (_, i) => String(i + 1)),
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'product_ids')).toBe(true);
  });

  it('accepts valid date_from and date_to', async () => {
    const dto = await validateQuery({
      date_from: '2026-06-01',
      date_to: '2026-06-14',
    });
    expect(dto.date_from).toBe('2026-06-01');
    expect(dto.date_to).toBe('2026-06-14');
  });

  it('rejects invalid calendar dates', async () => {
    const dto = plainToInstance(DeliveryAvailabilityQueryDto, {
      date_from: '2026-06-31',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'date_from')).toBe(true);
  });
});