import { ConflictException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';
import { OrderReviewEligibility } from '../project/src/modules/reviews/order-review-eligibility.js';
import { ReviewsService } from '../project/src/modules/reviews/reviews.service.js';
import { Review } from '../project/src/modules/reviews/entities/review.entity.js';

function setup(readResult: Awaited<ReturnType<OrderReviewEligibility['read']>> = {
  status: 'delivered',
  firstDeliveredAt: new Date(Date.now() - 60_000),
  items: [{ id: 11, product_id: 501 }, { id: 12, product_id: 502 }],
}) {
  const saved: Review[][] = [];
  const repository = {
    existsBy: vi.fn().mockResolvedValue(false),
    create: vi.fn((value: Partial<Review>) => value),
    save: vi.fn(async (rows: Review[]) => { saved.push(rows); return rows; }),
  };
  const manager = { getRepository: vi.fn(() => repository) } as unknown as EntityManager;
  const dataSource = { transaction: vi.fn(async (work: (manager: EntityManager) => unknown) => work(manager)) } as unknown as DataSource;
  const eligibility = { read: vi.fn().mockResolvedValue(readResult) } as unknown as OrderReviewEligibility;
  return { service: new ReviewsService(dataSource, eligibility), eligibility, manager, repository, saved };
}

describe('ReviewsService.submit', () => {
  const rows = [{ order_item_id: 11, rating: 5 }, { order_item_id: 12, rating: 3, comment: 'ممتاز' }];

  it('uses the transaction-aware eligibility port and derives product IDs for a subset', async () => {
    const { service, eligibility, manager, repository } = setup();
    const result = await service.submit(7, 91, [rows[1]!]);

    expect(vi.mocked(eligibility.read)).toHaveBeenCalledWith(manager, 7, 91, [12]);
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ order_item_id: 12, product_id: 502, rating: 3 }));
    expect(repository.save).toHaveBeenCalledOnce();
    expect(result).toHaveLength(1);
  });

  it('allows a later submission for remaining items and normalizes omitted comments to null', async () => {
    const { service, repository } = setup();
    await service.submit(7, 91, [rows[0]!]);
    await service.submit(7, 91, [rows[1]!]);
    expect(repository.save).toHaveBeenCalledTimes(2);
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ order_item_id: 11, comment: null }));
  });

  it('rejects missing or foreign order and item membership without writing', async () => {
    for (const result of [null, { status: 'delivered' as const, firstDeliveredAt: new Date(), items: [{ id: 12, product_id: 502 }] }]) {
      const { service, repository } = setup(result);
      await expect(service.submit(7, 91, [rows[0]!])).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.save).not.toHaveBeenCalled();
    }
  });

  it('checks status before history and rejects undelivered orders', async () => {
    const { service, repository } = setup({ status: 'confirmed', firstDeliveredAt: null, items: [{ id: 11, product_id: 501 }] });
    await expect(service.submit(7, 91, [rows[0]!])).rejects.toMatchObject({ response: { code: 'ORDER_NOT_DELIVERED' } });
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('treats missing history for a delivered order as an internal error without writing', async () => {
    const { service, repository } = setup({ status: 'delivered', firstDeliveredAt: null, items: [{ id: 11, product_id: 501 }] });
    await expect(service.submit(7, 91, [rows[0]!])).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('enforces the exact seven day cutoff and the millisecond before it', async () => {
    const { isReviewWindowOpen, reviewDeadline } = await import('../project/src/modules/reviews/order-review-eligibility.js');
    const deadline = reviewDeadline(new Date('2026-01-01T00:00:00.000Z'))!;
    expect(isReviewWindowOpen(deadline, new Date(deadline.getTime() - 1))).toBe(true);
    expect(isReviewWindowOpen(deadline, deadline)).toBe(false);
    expect(isReviewWindowOpen(deadline, new Date(deadline.getTime() + 1))).toBe(false);
  });

  it('rejects duplicate IDs in a batch and already reviewed items without a write', async () => {
    const duplicate = setup();
    await expect(duplicate.service.submit(7, 91, [rows[0]!, rows[0]!])).rejects.toMatchObject({ response: { code: 'REVIEW_ALREADY_EXISTS' } });
    expect(duplicate.repository.save).not.toHaveBeenCalled();

    const existing = setup();
    vi.mocked(existing.repository.existsBy).mockResolvedValue(true);
    await expect(existing.service.submit(7, 91, [rows[0]!])).rejects.toBeInstanceOf(ConflictException);
    expect(existing.repository.save).not.toHaveBeenCalled();
  });
});
