import { describe, expect, it, vi } from 'vitest';
import { FallbackSmsSender, type SmsSender } from './sms-sender.js';

describe('FallbackSmsSender', () => {
  it('uses the primary successfully when it succeeds', async () => {
    const primary: SmsSender = { sendOtp: vi.fn().mockResolvedValue({ delivery_mode: 'whatsapp' }) };
    const mock: SmsSender = { sendOtp: vi.fn().mockResolvedValue({ delivery_mode: 'mock' }) };
    const sender = new FallbackSmsSender(primary, mock, 100);

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق')).resolves.toEqual({ delivery_mode: 'whatsapp' });
    expect(primary.sendOtp).toHaveBeenCalledWith('+963900000000', 'رمز التحقق');
    expect(mock.sendOtp).not.toHaveBeenCalled();
  });

  it('uses the mock fallback without throwing when the primary throws', async () => {
    const primary: SmsSender = { sendOtp: vi.fn().mockRejectedValue(new Error('provider failure')) };
    const mock: SmsSender = { sendOtp: vi.fn().mockResolvedValue({ delivery_mode: 'mock' }) };
    const sender = new FallbackSmsSender(primary, mock, 100);

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق')).resolves.toEqual({ delivery_mode: 'mock' });
    expect(primary.sendOtp).toHaveBeenCalledOnce();
    expect(mock.sendOtp).toHaveBeenCalledWith('+963900000000', 'رمز التحقق');
  });

  it('uses the mock fallback without throwing when the primary times out', async () => {
    const primary: SmsSender = { sendOtp: vi.fn(() => new Promise(() => undefined)) };
    const mock: SmsSender = { sendOtp: vi.fn().mockResolvedValue({ delivery_mode: 'mock' }) };
    const sender = new FallbackSmsSender(primary, mock, 5);

    await expect(sender.sendOtp('+963900000000', 'رمز التحقق')).resolves.toEqual({ delivery_mode: 'mock' });
    expect(primary.sendOtp).toHaveBeenCalledOnce();
    expect(mock.sendOtp).toHaveBeenCalledWith('+963900000000', 'رمز التحقق');
  });
});
