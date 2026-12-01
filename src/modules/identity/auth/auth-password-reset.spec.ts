import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { OtpService } from './otp.service.js';
import { OtpPurpose } from '../entities/otp-challenge.entity.js';

describe('AuthService password reset', () => {
  function createMocks() {
    const userRepository = {
      findOne: vi.fn().mockResolvedValue({
        id: 7,
        password_hash: '$argon2id$old',
      }),
    };
    const otpRepository = {
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
      remove: vi.fn().mockResolvedValue(undefined),
      findOne: vi.fn().mockResolvedValue(null),
    };
    const refreshRepository = {
      update: vi.fn().mockResolvedValue(undefined),
    };
    const passwordService = {
      hash: vi.fn().mockResolvedValue('$argon2id$new'),
      verify: vi.fn(),
    };
    const otpService = new OtpService();
    const tokenService = {
      generateResetToken: vi.fn(() => 'reset-token'),
      hashRefreshToken: vi.fn((token: string) => `hash:${token}`),
      generateRefreshToken: vi.fn(),
      signAccessToken: vi.fn(),
    };
    const smsSender = { send: vi.fn().mockResolvedValue(undefined) };

    const transactionUserRepository = {
      findOne: vi.fn().mockResolvedValue({ id: 7, password_hash: '$argon2id$old' }),
      save: vi.fn(async (value) => value),
    };
    const transactionOtpRepository = {
      findOne: otpRepository.findOne,
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
    };
    const transactionRefreshRepository = {
      update: vi.fn().mockResolvedValue(undefined),
    };
    const dataSource = {
      transaction: vi.fn(async (callback) => callback({
        getRepository: vi.fn((entity) => {
          if (entity.name === 'User') return transactionUserRepository;
          if (entity.name === 'OtpChallenge') return transactionOtpRepository;
          return transactionRefreshRepository;
        }),
      })),
    };

    const service = new AuthService(
      userRepository as never,
      otpRepository as never,
      refreshRepository as never,
      passwordService as never,
      otpService,
      tokenService as never,
      smsSender,
      dataSource as never,
    );

    return {
      service, userRepository, otpRepository, refreshRepository, passwordService,
      otpService, tokenService, smsSender, dataSource,
      transactionUserRepository, transactionOtpRepository, transactionRefreshRepository,
    };
  }

  it('returns the same response and creates/sends a reset OTP for a registered phone', async () => {
    const mocks = createMocks();

    const result = await mocks.service.forgotPassword({ phone: '+963900000000' });

    expect(mocks.otpRepository.delete).toHaveBeenCalledWith(expect.objectContaining({
      purpose: OtpPurpose.PASSWORD_RESET,
    }));
    expect(mocks.otpRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      purpose: OtpPurpose.PASSWORD_RESET,
      user_id: 7,
    }));
    expect(mocks.smsSender.send).toHaveBeenCalledOnce();
    expect(result.phone).toBe('+963900000000');
  });

  it('does not reveal or create a challenge for an unknown phone', async () => {
    const mocks = createMocks();
    mocks.userRepository.findOne.mockResolvedValue(null);

    const result = await mocks.service.forgotPassword({ phone: '+963999999999' });

    expect(mocks.otpRepository.save).not.toHaveBeenCalled();
    expect(mocks.smsSender.send).not.toHaveBeenCalled();
    expect(result.phone).toBe('+963999999999');
  });

  it('increments reset OTP attempts on a wrong code', async () => {
    const mocks = createMocks();
    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000',
      purpose: OtpPurpose.PASSWORD_RESET,
      code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 1,
      consumed_at: null,
      user_id: 7,
    });

    await expect(mocks.service.verifyPasswordResetOtp({
      phone: '+963900000000', code: '654321',
    })).rejects.toBeInstanceOf(BadRequestException);

    expect(mocks.transactionOtpRepository.save).toHaveBeenCalledWith(expect.objectContaining({ attempt_count: 2 }));
  });

  it('rejects expired or sixth-attempt reset OTPs', async () => {
    const mocks = createMocks();

    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000', code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() - 60_000), attempt_count: 0,
      consumed_at: null, user_id: 7,
    });
    await expect(mocks.service.verifyPasswordResetOtp({ phone: '+963900000000', code: '123456' }))
      .rejects.toMatchObject({ response: { code: 'INVALID_OTP' } });

    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000', code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() + 60_000), attempt_count: 5,
      consumed_at: null, user_id: 7,
    });
    await expect(mocks.service.verifyPasswordResetOtp({ phone: '+963900000000', code: '123456' }))
      .rejects.toMatchObject({ response: { code: 'INVALID_OTP' } });
  });

  it('returns a hashed single-use reset token after OTP success', async () => {
    const mocks = createMocks();
    mocks.otpRepository.findOne.mockResolvedValue({
      phone: '+963900000000',
      purpose: OtpPurpose.PASSWORD_RESET,
      code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 0,
      consumed_at: null,
      user_id: 7,
    });

    const result = await mocks.service.verifyPasswordResetOtp({
      phone: '+963900000000', code: '123456',
    });

    expect(result).toEqual({ reset_token: 'reset-token' });
    expect(mocks.transactionOtpRepository.save).toHaveBeenCalledTimes(2);
    expect(mocks.transactionOtpRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      code_hash: 'hash:reset-token',
      user_id: 7,
      consumed_at: null,
    }));
  });

  it('resets the password and revokes refresh tokens in one transaction', async () => {
    const mocks = createMocks();
    mocks.otpRepository.findOne.mockResolvedValue({
      user_id: 7,
      code_hash: 'hash:reset-token',
      expires_at: new Date(Date.now() + 60_000),
      consumed_at: null,
    });

    await mocks.service.resetPassword({
      reset_token: 'reset-token',
      password: 'new-password123',
      confirm_password: 'new-password123',
    });

    expect(mocks.passwordService.hash).toHaveBeenCalledWith('new-password123');
    expect(mocks.dataSource.transaction).toHaveBeenCalledOnce();
    expect(mocks.transactionUserRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      password_hash: '$argon2id$new',
    }));
    expect(mocks.transactionOtpRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      consumed_at: expect.any(Date),
    }));
    expect(mocks.transactionRefreshRepository.update).toHaveBeenCalledWith(
      { user_id: 7 },
      { revoked_at: expect.any(Date) },
    );
  });

  it('rejects password mismatch and invalid reset tokens', async () => {
    const mocks = createMocks();

    await expect(mocks.service.resetPassword({
      reset_token: 'reset-token', password: 'new-password123', confirm_password: 'different',
    })).rejects.toBeInstanceOf(BadRequestException);

    mocks.otpRepository.findOne.mockResolvedValue(null);
    await expect(mocks.service.resetPassword({
      reset_token: 'unknown', password: 'new-password123', confirm_password: 'new-password123',
    })).rejects.toBeInstanceOf(BadRequestException);
  });
});
