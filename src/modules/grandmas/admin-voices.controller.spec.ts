import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { GrandmasService } from './grandmas.service.js';
import { AdminVoicesController } from './admin-voices.controller.js';

describe('AdminVoicesController', () => {
  it('maps an admin voice with its computed public URL and audits inside the transaction', async () => {
    const voice = { id: 3, uuid: 'a-uuid', grandma_id: 1, audio_url: 'https://example.com/a', status: 'active' };
    const manager = {};
    const request = {} as Request;
    const record = vi.fn().mockResolvedValue(undefined);
    const createVoice = vi.fn(async (_id, _input, audit) => { await audit(manager, voice); return voice; });
    const controller = new AdminVoicesController({ createVoice } as unknown as GrandmasService, { record }, { forUuid: (uuid) => `https://example.com/${uuid}` });
    expect(await controller.create({ grandmaId: 1 }, { audio_url: voice.audio_url, status: 'active' }, request)).toMatchObject({ id: 3, public_url: 'https://example.com/a-uuid' });
    expect(record).toHaveBeenCalledWith(manager, request, voice);
  });

  it.todo('uses the real permission guard and activity writer [PENDING-G1]');
  it.todo('uses configured URL and storage interfaces [PENDING-G5]');
});
