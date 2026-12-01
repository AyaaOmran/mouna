import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { describe, expect, it } from 'vitest';
import { RegisterRequest } from './register-request.dto.js';
import { OtpVerifyRequest } from './otp-verify-request.dto.js';
import { LoginRequest } from './login-request.dto.js';
import { PhoneRequest } from './phone-request.dto.js';
import { RefreshTokenRequest } from './refresh-token-request.dto.js';
import { ResetPasswordRequest } from './reset-password-request.dto.js';

async function errorsFor<T extends object>(Dto: new () => T, value: object): Promise<string[]> {
  const dto = plainToInstance(Dto, value);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return errors.map((error) => error.property);
}

describe('auth DTOs', () => {
  it('validates registration fields and password confirmation', async () => {
    const valid = await errorsFor(RegisterRequest, {
      first_name: 'سارة', last_name: 'علي', phone: '+963900000000',
      password: 'password123', confirm_password: 'password123', accept_terms: true,
    });
    expect(valid).toEqual([]);

    const mismatched = await errorsFor(RegisterRequest, {
      first_name: 'سارة', last_name: 'علي', phone: '+963900000000',
      password: 'password123', confirm_password: 'different123', accept_terms: true,
    });
    expect(mismatched).toContain('confirm_password');
  });

  it('validates six-digit OTP codes', async () => {
    expect(await errorsFor(OtpVerifyRequest, { phone: '+963900000000', code: '123456' })).toEqual([]);
    expect(await errorsFor(OtpVerifyRequest, { phone: '+963900000000', code: '12345x' })).toContain('code');
  });

  it('validates login, phone, refresh, and reset-password requests', async () => {
    expect(await errorsFor(LoginRequest, { phone: '+963900000000', password: 'password123' })).toEqual([]);
    expect(await errorsFor(PhoneRequest, { phone: '+963900000000' })).toEqual([]);
    expect(await errorsFor(RefreshTokenRequest, { refresh_token: 'opaque' })).toEqual([]);
    expect(await errorsFor(ResetPasswordRequest, {
      reset_token: 'token', password: 'password123', confirm_password: 'password123',
    })).toEqual([]);
  });

  it('forbids fields not declared by the contract', async () => {
    expect(await errorsFor(LoginRequest, { phone: '+963900000000', password: 'password123', role: 'admin' }))
      .toContain('role');
  });
});
