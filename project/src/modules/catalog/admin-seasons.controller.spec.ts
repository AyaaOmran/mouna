import { ValidationPipe } from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { AdminSeasonsController } from './admin-seasons.controller.js';
import { SeasonInputDto } from './dto/admin-seasons.dto.js';
import type { SeasonService } from './season.service.js';

describe('AdminSeasonsController', () => {
  it('returns computed status and passes the request to the audit writer', async () => {
    const season = { id: 1, name: 'موسم', start_date: '2026-12-01', end_date: '2026-12-31', created_at: new Date(), updated_at: new Date() };
    const manager = {};
    const request = {} as Request;
    const record = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn(async (_input, audit) => { await audit(manager, season); return season; });
    const status = vi.fn().mockReturnValue('active');
    const controller = new AdminSeasonsController({ create, status } as unknown as SeasonService, { record }, { today: () => '2026-12-15' });
    const mapped = { id: String(season.id), name: season.name, start_date: season.start_date, end_date: season.end_date, created_at: season.created_at, updated_at: season.updated_at, status: 'active' as const };
    const created = await controller.create(season, request);
    expect(created).toEqual(mapped);
    expect(typeof created.id).toBe('string');
    expect(record).toHaveBeenCalledWith(manager, request, season);
    expect(status).toHaveBeenCalledWith(season, '2026-12-15');
  });

  it('rejects invalid calendar dates', async () => {
    const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
    await expect(pipe.transform({ name: 'موسم', start_date: '2026-02-30', end_date: '2026-03-01' }, { type: 'body', metatype: SeasonInputDto })).rejects.toThrow();
  });

  it('returns the Swagger array shape with store-local computed status', async () => {
    const season = { id: 1, name: 'موسم', start_date: '2026-12-01', end_date: '2026-12-31', created_at: new Date(), updated_at: new Date() };
    const listAdmin = vi.fn().mockResolvedValue([season]);
    const status = vi.fn().mockReturnValue('active');
    const controller = new AdminSeasonsController({ listAdmin, status } as unknown as SeasonService, { record: vi.fn() }, { today: () => '2026-12-15' });
    await expect(controller.list()).resolves.toEqual([{
      id: String(season.id), name: season.name, start_date: season.start_date, end_date: season.end_date,
      created_at: season.created_at, updated_at: season.updated_at, status: 'active',
    }]);
    const [mapped] = await controller.list();
    expect(typeof mapped.id).toBe('string');
    expect(status).toHaveBeenCalledWith(season, '2026-12-15');
  });

});
