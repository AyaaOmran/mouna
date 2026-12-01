import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { OtpService } from './otp.service.js';
import { OtpPurpose } from '../entities/otp-challenge.entity.js';

function exceptionCode(error: unknown): unknown {
  return (error as { response?: { code?: unknown } }).response?.code;
}

describe('AuthService registration', () => {
  function createMocks(challenge?: Record<string, unknown>) {
    const userRepository = {
      findOne: vi.fn().mockResolvedValue(null),
    };
    const otpRepository = {
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
      remove: vi.fn().mockResolvedValue(undefined),
      findOne: vi.fn().mockResolvedValue(challenge ?? null),
    };
    const passwordService = { hash: vi.fn().mockResolvedValue('$argon2id$hash') };
    const otpService = new OtpService();
    const tokenService = {
      generateRefreshToken: vi.fn(() => 'opaque-refresh-token'),
      hashRefreshToken: vi.fn(() => 'a'.repeat(64)),
      signAccessToken: vi.fn(() => 'signed-access-token'),
    };
    const smsSender = { send: vi.fn().mockResolvedValue(undefined) };

    const userRepositoryInTransaction = {
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => ({
        ...value,
        id: 42,
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        updated_at: new Date('2026-01-01T00:00:00.000Z'),
      })),
    };
    const refreshRepositoryInTransaction = {
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
    };
    const otpRepositoryInTransaction = {
      findOne: otpRepository.findOne,
      save: vi.fn(async (value) => value),
    };
    const dataSource = {
      transaction: vi.fn(async (callback) => callback({
        getRepository: vi.fn((entity) => {
          if (entity.name === 'User') return userRepositoryInTransaction;
          if (entity.name === 'RefreshToken') return refreshRepositoryInTransaction;
          return otpRepositoryInTransaction;
        }),
      })),
    };

    const service = new AuthService(
      userRepository as never,
      otpRepository as never,
      { findOne: vi.fn(), save: vi.fn() } as never,
      passwordService as never,
      otpService,
      tokenService as never,
      smsSender,
      dataSource as never,
    );

    return {
      service,
      userRepository,
      otpRepository,
      passwordService,
      otpService,
      tokenService,
      smsSender,
      dataSource,
      userRepositoryInTransaction,
      refreshRepositoryInTransaction,
      otpRepositoryInTransaction,
    };
  }

  it('successfully registers and creates an unconsumed OTP challenge', async () => {
    const mocks = createMocks();
    const expiresBefore = Date.now();

    const result = await mocks.service.register({
      first_name: 'سارة',
      last_name: 'علي',
      phone: '+963900000000',
      password: 'password123',
      confirm_password: 'password123',
      accept_terms: true,
    });

    expect(mocks.otpRepository.delete).toHaveBeenCalledWith(expect.objectContaining({
      phone: '+963900000000',
      purpose: OtpPurpose.REGISTER,
    }));
    expect(mocks.passwordService.hash).toHaveBeenCalledWith('password123');
    expect(mocks.otpRepository.save).toHaveBeenCalledOnce();
    expect(mocks.smsSender.send).toHaveBeenCalledWith(
      '+963900000000',
      expect.stringContaining('رمز التحقق الخاص بك'),
    );
    expect(result.phone).toBe('+963900000000');
    expect(new Date(result.expires_at).getTime()).toBeGreaterThan(expiresBefore);
  });

  it('removes the OTP challenge when SMS delivery fails closed', async () => {
    const mocks = createMocks();
    mocks.smsSender.send.mockRejectedValue({ response: { code: 'SMS_PROVIDER_UNAVAILABLE' } });

    await expect(mocks.service.register({
      first_name: 'سارة', last_name: 'علي', phone: '+963900000000',
      password: 'password123', confirm_password: 'password123', accept_terms: true,
    })).rejects.toBeDefined();
    expect(mocks.otpRepository.remove).toHaveBeenCalledOnce();
  });

  it('rejects a duplicate phone with conflict', async () => {
    const mocks = createMocks();
    mocks.userRepository.findOne.mockResolvedValue({ id: 1, phone: '+963900000000' });

    await expect(mocks.service.register({
      first_name: 'سارة', last_name: 'علي', phone: '+963900000000',
      password: 'password123', confirm_password: 'password123', accept_terms: true,
    })).rejects.toBeInstanceOf(ConflictException);
  });

  it('increments attempts for a wrong code', async () => {
    const mocks = createMocks();
    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000',
      purpose: OtpPurpose.REGISTER,
      code_hash: mocksOtpHash(mocks.otpService, '123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 1,
      consumed_at: null,
    });

    await expect(mocks.service.verifyRegistrationOtp({ phone: '+963900000000', code: '654321' }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(mocks.otpRepositoryInTransaction.save).toHaveBeenCalledWith(expect.objectContaining({ attempt_count: 2 }));
  });

  it('rejects the sixth attempt', async () => {
    const mocks = createMocks();
    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000',
      purpose: OtpPurpose.REGISTER,
      code_hash: mocksOtpHash(mocks.otpService, '123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 5,
      consumed_at: null,
    });

    try {
      await mocks.service.verifyRegistrationOtp({ phone: '+963900000000', code: '123456' });
      throw new Error('Expected INVALID_OTP');
    } catch (error) {
      expect(exceptionCode(error)).toBe('INVALID_OTP');
    }
  });

  it('rejects an expired code', async () => {
    const mocks = createMocks();
    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000',
      purpose: OtpPurpose.REGISTER,
      code_hash: mocksOtpHash(mocks.otpService, '123456'),
      expires_at: new Date(Date.now() - 60_000),
      attempt_count: 0,
      consumed_at: null,
    });

    try {
      await mocks.service.verifyRegistrationOtp({ phone: '+963900000000', code: '123456' });
      throw new Error('Expected INVALID_OTP');
    } catch (error) {
      expect(exceptionCode(error)).toBe('INVALID_OTP');
    }
  });

  it('creates the user and refresh token atomically on successful verification', async () => {
    const mocks = createMocks();
    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000',
      purpose: OtpPurpose.REGISTER,
      code_hash: mocksOtpHash(mocks.otpService, '123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 2,
      consumed_at: null,
      first_name: 'سارة',
      last_name: 'علي',
      password_hash: '$argon2id$hash',
    });

    const result = await mocks.service.verifyRegistrationOtp({
      phone: '+963900000000',
      code: '123456',
    });

    expect(mocks.dataSource.transaction).toHaveBeenCalledOnce();
    expect(mocks.userRepositoryInTransaction.save).toHaveBeenCalledOnce();
    expect(mocks.refreshRepositoryInTransaction.save).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 42,
      token_hash: 'a'.repeat(64),
    }));
    expect(mocks.otpRepositoryInTransaction.save).toHaveBeenCalledWith(expect.objectContaining({
      consumed_at: expect.any(Date),
      user_id: 42,
    }));
    expect(result.access_token).toBe('signed-access-token');
    expect(result.refresh_token).toBe('opaque-refresh-token');
    expect(result.token_type).toBe('Bearer');
  });
});

function mocksOtpHash(otpService: OtpService, code: string): string {
  return otpService.hashCode(code);
}
