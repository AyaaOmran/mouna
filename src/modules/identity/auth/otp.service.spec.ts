import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { OtpService } from './otp.service.js';

describe('OtpService', () => {
  const service = new OtpService();

  it('generates a six-digit numeric code', () => {
    expect(service.generateCode()).toMatch(/^\d{6}$/);
  });

  it('uses OTP_DEMO_CODE only for direct mock provider', () => {
    const config = { get: vi.fn((key: string) => {
      if (key === 'SMS_PROVIDER') return 'mock';
      if (key === 'OTP_DEMO_CODE') return '123456';
      return undefined;
    }) } as unknown as ConfigService;
    const demoService = new OtpService(config);

    expect(demoService.generateCode()).toBe('123456');
    const hash = demoService.hashCode(demoService.generateCode());
    expect(demoService.verifyCode('123456', hash)).toBe(true);
  });

  it('generates a random code for ultramsg instead of OTP_DEMO_CODE', () => {
    const config = { get: vi.fn((key: string) => {
      if (key === 'SMS_PROVIDER') return 'ultramsg';
      if (key === 'OTP_DEMO_CODE') return '123456';
      return undefined;
    }) } as unknown as ConfigService;
    const ultramsgService = new OtpService(config);

    const code = ultramsgService.generateCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(code).not.toBe('123456');
    expect(ultramsgService.verifyCode(code, ultramsgService.hashCode(code))).toBe(true);
  });

  it('returns the primary delivery mode from SMS configuration', () => {
    const mockConfig = { get: vi.fn((key: string) => key === 'SMS_PROVIDER' ? 'mock' : undefined) } as unknown as ConfigService;
    expect(new OtpService(mockConfig).getPrimaryDeliveryMode()).toBe('mock');

    const whatsappConfig = { get: vi.fn((key: string) => key === 'SMS_PROVIDER' ? 'ultramsg' : undefined) } as unknown as ConfigService;
    expect(new OtpService(whatsappConfig).getPrimaryDeliveryMode()).toBe('whatsapp');
  });

  it('hashes and verifies a code in constant-time comparison', () => {
    const hash = service.hashCode('123456');

    expect(hash).toHaveLength(64);
    expect(service.verifyCode('123456', hash)).toBe(true);
    expect(service.verifyCode('654321', hash)).toBe(false);
  });
});
