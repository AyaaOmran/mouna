import { UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ReviewsController } from '../project/src/modules/reviews/reviews.controller.js';
import type { ReviewsService } from '../project/src/modules/reviews/reviews.service.js';

describe('ReviewsController.submit', () => {
  it('passes the authenticated customer and maps identifiers to response strings', async () => {
    const now = new Date('2026-11-30T12:00:00.000Z');
    const service = { submit: vi.fn().mockResolvedValue([{ id: 8, order_item_id: 12, product_id: 99, rating: 5, comment: null, published_at: now, created_at: now, updated_at: now }]) };
    const controller = new ReviewsController(service as unknown as ReviewsService);
    const result = await controller.submit({ user: { id: 42 } } as never, '91', { reviews: [{ order_item_id: '12', rating: 5 }] });

    expect(service.submit).toHaveBeenCalledWith(42, 91, [{ order_item_id: 12, rating: 5 }]);
    expect(result[0]).toMatchObject({ id: '8', order_item_id: '12', product_id: '99' });
  });

  it('rejects malformed or out-of-range order and item IDs before service access', async () => {
    const service = { submit: vi.fn() };
    const controller = new ReviewsController(service as unknown as ReviewsService);
    for (const [orderId, itemId] of [['nope', '12'], ['91', '2147483648'], ['91', '0']]) {
      await expect(controller.submit({ user: { id: 42 } } as never, orderId!, { reviews: [{ order_item_id: itemId!, rating: 5 }] })).rejects.toBeInstanceOf(UnprocessableEntityException);
    }
    expect(service.submit).not.toHaveBeenCalled();
  });
});
