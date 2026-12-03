import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { UltraMsgSmsSender } from './ultramsg-sms-sender.js';

function createConfig(): ConfigService {
  const values: Record<string, string> = {
    ULTRAMSG_INSTANCE_ID: 'instance123',
    ULTRAMSG_TOKEN: 'secret-token',
  };

  return { get: vi.fn((key: string) => values[key]) } as unknown as ConfigService;
}

describe('UltraMsgSmsSender', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts a WhatsApp text successfully', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ sent: 'true' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const sender = new UltraMsgSmsSender(createConfig());
    await expect(sender.sendOtp('+963900000000', 'رمز التحقق: 123456')).resolves.toEqual({ delivery_mode: 'whatsapp' });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.ultramsg.com/instance123/messages/chat');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const body = init.body as URLSearchParams;
    expect(body.get('token')).toBe('secret-token');
    expect(body.get('to')).toBe('+963900000000');
    expect(body.get('body')).toBe('رمز التحقق: 123456');
  });

  it('fails closed when required configuration is missing', async () => {
    const config = { get: vi.fn(() => '') } as unknown as ConfigService;
    await expect(new UltraMsgSmsSender(config).sendOtp('+963900000000', 'رمز التحقق'))
      .rejects.toMatchObject({ response: { code: 'SMS_DELIVERY_FAILED' } });
  });

  it('throws for a non-2xx HTTP response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: vi.fn(),
    }));

    const sender = new UltraMsgSmsSender(createConfig());

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق')).rejects.toMatchObject({
      response: { code: 'SMS_DELIVERY_FAILED' },
    });
  });

  it('throws when the request times out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('Timeout', 'TimeoutError')));

    const sender = new UltraMsgSmsSender(createConfig());

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق')).rejects.toMatchObject({
      response: { code: 'SMS_DELIVERY_FAILED' },
    });
  });

  it('throws when the response reports an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ error: 'invalid token' }),
    }));

    const sender = new UltraMsgSmsSender(createConfig());

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق')).rejects.toMatchObject({
      response: { code: 'SMS_DELIVERY_FAILED' },
    });
  });
});
