import { describe, expect, it } from 'vitest';
import { OtpService } from './otp.service.js';

describe('OtpService', () => {
  const service = new OtpService();

  it('generates a six-digit numeric code', () => {
    expect(service.generateCode()).toMatch(/^\d{6}$/);
  });

  it('hashes and verifies a code in constant-time comparison', () => {
    const hash = service.hashCode('123456');

    expect(hash).toHaveLength(64);
    expect(service.verifyCode('123456', hash)).toBe(true);
    expect(service.verifyCode('654321', hash)).toBe(false);
  });
});
