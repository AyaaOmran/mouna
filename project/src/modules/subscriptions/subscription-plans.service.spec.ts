import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { QueryFailedError } from 'typeorm';
import { SubscriptionPlansService } from './subscription-plans.service.js';

function harness() {
  const plansRepo = {
    createQueryBuilder: vi.fn(),
    findOneBy: vi.fn(),
    create: vi.fn((value) => value ?? {}),
    save: vi.fn(async (value) => ({ ...value, id: value.id ?? 11 })),
    findOne: vi.fn(),
    remove: vi.fn(),
  };
  const manager = { getRepository: vi.fn(() => plansRepo) };
  const dataSource = {
    transaction: vi.fn(async (callback) => callback(manager)),
    getRepository: vi.fn(() => plansRepo),
  };
  const products = {
    boxBelongsToGrandma: vi.fn(async () => true),
    view: vi.fn(async () => ({
      grandma: { id: 4, name: 'Grandma' }, category: { id: 2, name: 'Boxes', allows_shipping: true },
      id: 8, price: 99, box: { items: [] },
    })),
  };
  plansRepo.findOne.mockResolvedValue({
    id: 11, grandma: { id: 4, name: 'Grandma' }, box_id: 8, price: '12.50', plan_type: 'weekly', name: 'Plan',
    season_id: null, image_url: null, duration_days: 7, deliveries_count: 1, availability_status: 'active',
  });
  const service = new SubscriptionPlansService(plansRepo as never, dataSource as never, products as never);
  return { service, plansRepo, manager, dataSource, products };
}

describe('SubscriptionPlansService', () => {
  it('applies the active-only public filter and reports pagination metadata', async () => {
    const { service, plansRepo } = harness();
    const qb = {
      leftJoinAndSelect: vi.fn().mockReturnThis(), andWhere: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), skip: vi.fn().mockReturnThis(), take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn(async () => [[{ id: 1, grandma: { id: 4, name: 'Grandma' }, box_id: 8, price: '12.00' }], 21]),
    };
    plansRepo.createQueryBuilder.mockReturnValue(qb);

    const result = await service.list(2, 10, { plan_type: 'weekly', grandma_id: 4 }, true);

    expect(qb.andWhere).toHaveBeenCalledWith('plan.plan_type = :type', { type: 'weekly' });
    expect(qb.andWhere).toHaveBeenCalledWith('plan.grandma_id = :grandma', { grandma: 4 });
    expect(qb.andWhere).toHaveBeenCalledWith('plan.availability_status = :availability', { availability: 'active' });
    expect(qb.skip).toHaveBeenCalledWith(10);
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 21, total_pages: 3 });
    expect(result.data[0].box.category).not.toHaveProperty('allows_shipping');
    expect(result.data[0].id).toBe('1');
    expect(result.data[0].grandma.id).toBe('4');
    expect(result.data[0].season_id).toBeNull();
  });

  it('validates the selected box owner and audits a saved plan in the write transaction', async () => {
    const { service, dataSource, products } = harness();
    const input = { grandma_id: 4, box_id: 8, plan_type: 'weekly' as const, name: 'Plan', price: 12.5, duration_days: 7, deliveries_count: 1, availability_status: 'active' as const };
    const audit = vi.fn(async () => undefined);

    const result = await service.save(input, audit);

    expect(products.boxBelongsToGrandma).toHaveBeenCalledWith(expect.anything(), 8, 4);
    expect(audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 11, price: '12.50' }), 'subscription_plan.create');
    expect(dataSource.transaction).toHaveBeenCalledOnce();
    expect(result.price).toBe(12.5);
    expect(result.box.price).toBe(99);
    expect(result.id).toBe('11');
    expect(result.grandma.id).toBe('4');
    expect(result.season_id).toBeNull();
  });

  it('stringifies a non-null season_id on the plan response', async () => {
    const { service, plansRepo } = harness();
    plansRepo.findOne.mockResolvedValue({
      id: 11, grandma: { id: 4, name: 'Grandma' }, box_id: 8, price: '12.50', plan_type: 'weekly', name: 'Plan',
      season_id: 9, image_url: null, duration_days: 7, deliveries_count: 1, availability_status: 'active',
    });

    const result = await service.get(11, false);

    expect(result.season_id).toBe('9');
    expect(result.id).toBe('11');
    expect(result.grandma.id).toBe('4');
  });

  it('rejects a box belonging to another grandma before saving', async () => {
    const { service, plansRepo, products } = harness();
    products.boxBelongsToGrandma.mockResolvedValue(false);
    const input = { grandma_id: 4, box_id: 8, plan_type: 'weekly' as const, name: 'Plan', price: 12, duration_days: 7, deliveries_count: 1, availability_status: 'active' as const };

    await expect(service.save(input, vi.fn())).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(plansRepo.save).not.toHaveBeenCalled();
  });

  it('maps only the named subscription foreign key to a conflict on delete', async () => {
    const { service, plansRepo } = harness();
    plansRepo.findOne.mockResolvedValue({ id: 5 });
    const driverError = Object.assign(new Error('referenced'), { code: '23503', constraint: 'FK_subscriptions_plan' });
    plansRepo.remove.mockRejectedValue(new QueryFailedError('DELETE', [], driverError));

    await expect(service.remove(5, vi.fn())).rejects.toBeInstanceOf(ConflictException);
  });
});
