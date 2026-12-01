import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { ConfiguredSmsSender } from './configured-sms-sender.js';

describe('ConfiguredSmsSender', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses console delivery for SMS_PROVIDER=console', async () => {
    const config = { get: vi.fn(() => 'console') } as unknown as ConfigService;
    const sender = new ConfiguredSmsSender(config);

    await expect(sender.send('+963900000000', 'رمز التحقق: 123456')).resolves.toBeUndefined();
  });

  it('uses UltraMsg for SMS_PROVIDER=ultramsg', async () => {
    const values: Record<string, string> = {
      SMS_PROVIDER: 'ultramsg',
      ULTRAMSG_INSTANCE_ID: 'instance123',
      ULTRAMSG_TOKEN: 'secret-token',
    };
    const config = { get: vi.fn((key: string) => values[key]) } as unknown as ConfigService;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ sent: 'true' }),
    }));

    const sender = new ConfiguredSmsSender(config);

    await expect(sender.send('+963900000000', 'رمز التحقق')).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('fails closed for an empty or unknown provider', async () => {
    const emptyConfig = { get: vi.fn(() => '') } as unknown as ConfigService;
    await expect(new ConfiguredSmsSender(emptyConfig).send('+963900000000', 'message'))
      .rejects.toMatchObject({ response: { code: 'SMS_PROVIDER_UNAVAILABLE' } });

    const unknownConfig = { get: vi.fn(() => 'vendor') } as unknown as ConfigService;
    await expect(new ConfiguredSmsSender(unknownConfig).send('+963900000000', 'message'))
      .rejects.toMatchObject({ response: { code: 'SMS_PROVIDER_UNAVAILABLE' } });
  });
});
