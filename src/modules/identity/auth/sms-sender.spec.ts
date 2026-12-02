import { describe, expect, it, vi } from 'vitest';
import { FallbackSmsSender, type SmsSender } from './sms-sender.js';

describe('FallbackSmsSender', () => {
  it('uses the primary successfully when it succeeds', async () => {
    const primary: SmsSender = { send: vi.fn().mockResolvedValue(undefined) };
    const mock: SmsSender = { send: vi.fn().mockResolvedValue(undefined) };
    const sender = new FallbackSmsSender(primary, mock, 100);

    await expect(sender.send('+963900000000', 'رمز التحقق')).resolves.toBeUndefined();
    expect(primary.send).toHaveBeenCalledWith('+963900000000', 'رمز التحقق');
    expect(mock.send).not.toHaveBeenCalled();
  });

  it('uses the mock fallback without throwing when the primary throws', async () => {
    const primary: SmsSender = { send: vi.fn().mockRejectedValue(new Error('provider failure')) };
    const mock: SmsSender = { send: vi.fn().mockResolvedValue(undefined) };
    const sender = new FallbackSmsSender(primary, mock, 100);

    await expect(sender.send('+963900000000', 'رمز التحقق')).resolves.toBeUndefined();
    expect(primary.send).toHaveBeenCalledOnce();
    expect(mock.send).toHaveBeenCalledWith('+963900000000', 'رمز التحقق');
  });

  it('uses the mock fallback without throwing when the primary times out', async () => {
    const primary: SmsSender = { send: vi.fn(() => new Promise<void>(() => undefined)) };
    const mock: SmsSender = { send: vi.fn().mockResolvedValue(undefined) };
    const sender = new FallbackSmsSender(primary, mock, 5);

    await expect(sender.send('+963900000000', 'رمز التحقق')).resolves.toBeUndefined();
    expect(primary.send).toHaveBeenCalledOnce();
    expect(mock.send).toHaveBeenCalledWith('+963900000000', 'رمز التحقق');
  });
});
