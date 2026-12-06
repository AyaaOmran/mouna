import { describe, expect, it, vi } from 'vitest';
import type { GrandmasService } from './grandmas.service.js';
import { GrandmaDetailController } from './grandma-detail.controller.js';

describe('GrandmaDetailController', () => {
  it('omits private fields and inactive messages from public detail', async () => {
    const grandma = { id: 1, name: 'جدة', status: 'active', admin_phone: 'private' };
    const voice = { id: 5, uuid: 'a-uuid', status: 'active', audio_url: 'https://example.com/a', title: null };
    const service = { get: vi.fn().mockResolvedValue(grandma), listRecipes: vi.fn().mockResolvedValue([]), listVoices: vi.fn().mockResolvedValue([voice, { ...voice, status: 'inactive' }]) };
    const controller = new GrandmaDetailController(service as unknown as GrandmasService, { forUuid: (uuid) => `https://example.com/${uuid}` });
    const response = await controller.detail({ grandmaId: 1 });
    expect(response).not.toHaveProperty('admin_phone');
    expect(response.voice_messages).toEqual([{ uuid: 'a-uuid', audio_url: voice.audio_url, public_url: 'https://example.com/a-uuid', title: null, grandma: { id: '1', name: 'جدة' } }]);
    expect(typeof response.id).toBe('string');
    expect(typeof response.voice_messages[0].grandma.id).toBe('string');
    expect(response.voice_messages[0]).not.toHaveProperty('id');
  });

  it('returns 404 for a pending grandma', async () => {
    const controller = new GrandmaDetailController({ get: vi.fn().mockResolvedValue({ id: 1, status: 'pending' }) } as unknown as GrandmasService, { forUuid: () => '' });
    await expect(controller.detail({ grandmaId: 1 })).rejects.toMatchObject({ status: 404 });
  });

  it('omits the superseded grandma rating from the public schema', async () => {
    const { GrandmaResponse } = await import('./dto/grandmas.responses.js');
    const properties = Reflect.getMetadata('swagger/apiModelPropertiesArray', GrandmaResponse.prototype) as string[] | undefined;
    expect(properties ?? []).not.toContain(':avg_rating');
  });
});
