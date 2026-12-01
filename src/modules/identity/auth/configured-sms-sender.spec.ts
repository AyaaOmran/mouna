import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { ConfiguredSmsSender } from './configured-sms-sender.js';

describe('ConfiguredSmsSender', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses console delivery for SMS_PROVIDER=console without logging sensitive content', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const config = { get: vi.fn(() => 'console') } as unknown as ConfigService;
    const sender = new ConfiguredSmsSender(config);

    await expect(sender.send('+963900000000', 'رمز التحقق: 123456')).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith('SMS delivery requested');
    expect(JSON.stringify(log.mock.calls)).not.toContain('+963900000000');
    expect(JSON.stringify(log.mock.calls)).not.toContain('123456');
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
