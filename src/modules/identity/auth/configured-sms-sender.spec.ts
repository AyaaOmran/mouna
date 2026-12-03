import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { ConfiguredSmsSender } from './configured-sms-sender.js';

describe('ConfiguredSmsSender', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses console delivery for SMS_PROVIDER=console', async () => {
    const config = { get: vi.fn(() => 'console') } as unknown as ConfigService;
    const sender = new ConfiguredSmsSender(config);

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق: 123456')).resolves.toEqual({ delivery_mode: 'mock' });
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

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق')).resolves.toEqual({ delivery_mode: 'whatsapp' });
    vi.unstubAllGlobals();
  });

  it('fails closed for an empty or unknown provider', () => {
    const emptyConfig = { get: vi.fn(() => '') } as unknown as ConfigService;
    expect(() => new ConfiguredSmsSender(emptyConfig)).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ code: 'SMS_PROVIDER_UNAVAILABLE' }) }),
    );

    const unknownConfig = { get: vi.fn(() => 'vendor') } as unknown as ConfigService;
    expect(() => new ConfiguredSmsSender(unknownConfig)).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ code: 'SMS_PROVIDER_UNAVAILABLE' }) }),
    );
  });
});
