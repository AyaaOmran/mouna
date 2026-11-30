import { describe, expect, it, vi } from 'vitest';
import type { SeasonService } from './season.service.js';
import { SeasonsController } from './seasons.controller.js';

describe('SeasonsController', () => {
  it('passes the store local date, pagination and filter to the service', async () => {
    const list = vi.fn().mockReturnValue({ data: [], meta: {} });
    const controller = new SeasonsController({ list } as unknown as SeasonService, { today: () => '2026-12-01' });
    await controller.list({ page: 2, limit: 10, status: 'active' });
    expect(list).toHaveBeenCalledWith(2, 10, '2026-12-01', 'active');
  });

  it.todo('uses the shared configured store timezone provider when available [PENDING-U3]');
});
