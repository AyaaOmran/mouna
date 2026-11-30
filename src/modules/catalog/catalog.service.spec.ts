import { describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import { CategoryService } from './category.service.js';
import { SeasonService } from './season.service.js';
import type { Category } from './entities/category.entity.js';
import type { Season } from './entities/season.entity.js';

describe('CategoryService', () => {
  it('filters the public list to active categories', async () => {
    const find = vi.fn().mockResolvedValue([]);
    const service = new CategoryService({ find } as unknown as Repository<Category>, {} as DataSource);
    await service.listPublic();
    expect(find).toHaveBeenCalledWith({ where: { status: 'active' }, order: { id: 'ASC' } });
  });

  it('writes the audit entry in the same transaction', async () => {
    const category = { id: 1, name: 'مونة', status: 'active', allows_shipping: true };
    const repository = { create: vi.fn().mockReturnValue(category), save: vi.fn().mockResolvedValue(category) };
    const manager = { getRepository: vi.fn().mockReturnValue(repository) };
    const dataSource = { transaction: vi.fn(async (fn) => fn(manager)) };
    const service = new CategoryService({} as Repository<Category>, dataSource as unknown as DataSource);
    const audit = vi.fn().mockResolvedValue(undefined);
    await service.create(category as Category, audit);
    expect(audit).toHaveBeenCalledWith(manager, category);
  });

  it.todo('uses the shared activity log writer [PENDING-G2]');
  it.todo('uses the shared Arabic message catalog [PENDING-G4]');
});

describe('SeasonService', () => {
  const service = new SeasonService({} as Repository<Season>, {} as DataSource);
  const season = { start_date: '2026-12-01', end_date: '2026-12-01' } as Season;

  it('computes upcoming, active, and ended status including equal boundaries', () => {
    expect(service.status(season, '2026-11-30')).toBe('upcoming');
    expect(service.status(season, '2026-12-01')).toBe('active');
    expect(service.status(season, '2026-12-02')).toBe('ended');
  });

  it('rejects an end date earlier than the start date', async () => {
    await expect(service.create({ name: 'موسم', start_date: '2026-12-02', end_date: '2026-12-01' }, vi.fn())).rejects.toMatchObject({ status: 422 });
  });

  it('filters seasons using the requested computed status', async () => {
    const query = {
      where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(), take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[season], 1]),
    };
    const listing = new SeasonService({ createQueryBuilder: vi.fn().mockReturnValue(query) } as unknown as Repository<Season>, {} as DataSource);
    const result = await listing.list(1, 20, '2026-12-01', 'active');
    expect(query.where).toHaveBeenCalledWith('season.start_date <= :today AND season.end_date >= :today', { today: '2026-12-01' });
    expect(result.data[0].status).toBe('active');
    expect(result.meta).toEqual({ page: 1, limit: 20, total: 1, total_pages: 1 });
  });

  it.todo('derives today using the shared store-date provider [PENDING-U3]');
  it.todo('uses the shared pagination helper [PENDING-G3]');
});
