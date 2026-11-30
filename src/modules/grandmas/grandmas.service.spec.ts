import { describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import { GrandmasService } from './grandmas.service.js';
import type { Grandma } from './entities/grandma.entity.js';
import type { Recipe } from './entities/recipe.entity.js';
import type { VoiceMessage } from './entities/voice-message.entity.js';

describe('GrandmasService', () => {
  it('applies public visibility, name and grandma-of-month filters', async () => {
    const query = {
      andWhere: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(), take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    };
    const repo = { createQueryBuilder: vi.fn().mockReturnValue(query) };
    const service = new GrandmasService(repo as unknown as Repository<Grandma>, {} as Repository<Recipe>, {} as Repository<VoiceMessage>, {} as DataSource);
    const result = await service.list(1, 20, { publicOnly: true, q: 'a%_', is_grandma_of_month: false });
    expect(query.andWhere).toHaveBeenCalledWith('grandma.status IN (:...statuses)', { statuses: ['active', 'unavailable'] });
    expect(query.andWhere).toHaveBeenCalledWith("grandma.name ILIKE :search ESCAPE '\\'", { search: '%a\\%\\_%' });
    expect(query.andWhere).toHaveBeenCalledWith('grandma.is_grandma_of_month = :ofMonth', { ofMonth: false });
    expect(result.meta).toEqual({ page: 1, limit: 20, total: 0, total_pages: 0 });
  });

  it('applies the admin status filter', async () => {
    const query = { andWhere: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), skip: vi.fn().mockReturnThis(), take: vi.fn().mockReturnThis(), getManyAndCount: vi.fn().mockResolvedValue([[], 0]) };
    const service = new GrandmasService({ createQueryBuilder: () => query } as unknown as Repository<Grandma>, {} as Repository<Recipe>, {} as Repository<VoiceMessage>, {} as DataSource);
    await service.list(1, 20, { status: 'pending' });
    expect(query.andWhere).toHaveBeenCalledWith('grandma.status = :status', { status: 'pending' });
  });

  it('changes grandma of the month and audits inside one transaction', async () => {
    const grandma = { id: 4, is_grandma_of_month: false };
    const repo = { findOneBy: vi.fn().mockResolvedValue(grandma), update: vi.fn(), save: vi.fn().mockResolvedValue({ ...grandma, is_grandma_of_month: true }) };
    const manager = { query: vi.fn(), getRepository: vi.fn().mockReturnValue(repo) };
    const dataSource = { transaction: vi.fn(async (callback) => callback(manager)) };
    const service = new GrandmasService({} as Repository<Grandma>, {} as Repository<Recipe>, {} as Repository<VoiceMessage>, dataSource as unknown as DataSource);
    const audit = vi.fn().mockResolvedValue(undefined);
    await service.setOfMonth(4, audit);
    expect(manager.query).toHaveBeenCalledWith('LOCK TABLE "grandmas" IN SHARE ROW EXCLUSIVE MODE');
    expect(repo.update).toHaveBeenCalledWith({ is_grandma_of_month: true }, { is_grandma_of_month: false });
    expect(audit).toHaveBeenCalledWith(manager, expect.objectContaining({ id: 4, is_grandma_of_month: true }));
  });

  it('rejects invalid public voice UUID without querying', async () => {
    const findOne = vi.fn();
    const service = new GrandmasService({} as Repository<Grandma>, {} as Repository<Recipe>, { findOne } as unknown as Repository<VoiceMessage>, {} as DataSource);
    await expect(service.getActiveVoice('invalid')).rejects.toMatchObject({ status: 404 });
    expect(findOne).not.toHaveBeenCalled();
  });

  it('looks up only active voice recordings', async () => {
    const findOne = vi.fn().mockResolvedValue(null);
    const service = new GrandmasService({} as Repository<Grandma>, {} as Repository<Recipe>, { findOne } as unknown as Repository<VoiceMessage>, {} as DataSource);
    const uuid = '00000000-0000-4000-8000-000000000000';
    await expect(service.getActiveVoice(uuid)).rejects.toMatchObject({ status: 404 });
    expect(findOne).toHaveBeenCalledWith({ where: { uuid, status: 'active' }, relations: { grandma: true } });
  });

  it.todo('uses the shared permission guard and status permission [PENDING-G1]');
  it.todo('writes through the shared activity log service [PENDING-G2]');
  it.todo('replaces the local pagination mapper [PENDING-G3]');
  it.todo('replaces local messages with the Arabic catalog [PENDING-G4]');
  it.todo('integrates the storage port for audio [PENDING-G5]');
});
