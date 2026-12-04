import { BadRequestException, ConflictException } from '@nestjs/common';
import { AccountService } from './account.service.js';
import { OtpService } from '../auth/otp.service.js';
import { OtpPurpose } from '../entities/otp-challenge.entity.js';
import { describe, it, expect, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    role: 'customer',
    status: 'active',
    first_name: 'سارة',
    last_name: 'علي',
    phone: '+963900000000',
    password_hash: '$argon2id$hash',
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createService(config?: ConfigService) {
  const user = makeUser();
  const users = {
    findOne: vi.fn().mockResolvedValue(user),
    save: vi.fn(async (value) => value),
  };
  const challenges = {
    delete: vi.fn().mockResolvedValue(undefined),
    create: vi.fn((value) => value),
    save: vi.fn(async (value) => ({ id: 11, ...value })),
    findOne: vi.fn(),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const refreshTokens = { update: vi.fn().mockResolvedValue(undefined) };
  const userPermissions = { find: vi.fn().mockResolvedValue([]) };
  const passwordService = {
    verify: vi.fn().mockResolvedValue(true),
    hash: vi.fn().mockResolvedValue('$argon2id$new'),
  };
  const otpService = new OtpService(config);
  const smsSender = { sendOtp: vi.fn().mockResolvedValue({ delivery_mode: 'whatsapp' }) };
  const txUsers = {
    findOne: vi.fn().mockResolvedValue(user),
    save: vi.fn(async (value) => value),
  };
  const txChallenges = {
    delete: vi.fn().mockResolvedValue(undefined),
    create: vi.fn((value) => value),
    save: vi.fn(async (value) => value),
    findOne: vi.fn(),
  };
  const txRefresh = { update: vi.fn().mockResolvedValue(undefined) };
  const dataSource = {
    query: vi.fn().mockResolvedValue([{ attempt_count: 2 }]),
    transaction: vi.fn(async (callback) => callback({
      query: vi.fn().mockResolvedValue([{ id: 11 }]),
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return txUsers;
        if (entity.name === 'RefreshToken') return txRefresh;
        return txChallenges;
      }),
    })),
  };
  const service = new AccountService(
    users as never,
    challenges as never,
    refreshTokens as never,
    userPermissions as never,
    passwordService as never,
    otpService,
    smsSender,
    dataSource as never,
  );
  return { service, user, users, challenges, refreshTokens, userPermissions, passwordService, otpService, smsSender, txUsers, txChallenges, txRefresh, dataSource };
}

describe('AccountService', () => {
  it('returns no password_hash and includes admin permissions', async () => {
    const mocks = createService();
    mocks.user.role = 'admin';
    mocks.userPermissions.find.mockResolvedValue([
      { permission: { key: 'orders.view' } },
      { permission: { key: 'products.view' } },
    ]);

    const profile = await mocks.service.getProfile(7);

    expect(JSON.stringify(profile)).not.toContain('password_hash');
    expect(profile.permissions).toEqual(['orders.view', 'products.view']);
  });

  it('updates only first and last name', async () => {
    const mocks = createService();
    const profile = await mocks.service.updateProfile(7, { first_name: 'منى', last_name: 'حسن' });
    expect(profile).toMatchObject({ first_name: 'منى', last_name: 'حسن', phone: '+963900000000' });
  });

  it('rejects same and duplicate phone changes', async () => {
    const mocks = createService();
    await expect(mocks.service.requestPhoneChange(7, { phone: '+963900000000' }))
      .rejects.toBeInstanceOf(ConflictException);

    mocks.users.findOne.mockResolvedValueOnce(makeUser()).mockResolvedValueOnce(makeUser({ id: 8, phone: '+963911111111' }));
    await expect(mocks.service.requestPhoneChange(7, { phone: '+963911111111' }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('creates a hashed phone-change challenge and sends SMS to the new phone', async () => {
    const mocks = createService();
    mocks.users.findOne.mockResolvedValueOnce(makeUser()).mockResolvedValueOnce(null);

    const result = await mocks.service.requestPhoneChange(7, { phone: '+963911111111' });

    expect(result.phone).toBe('+963911111111');
    expect(result.delivery_mode).toBe('whatsapp');
    expect(mocks.txChallenges.save).toHaveBeenCalledWith(expect.objectContaining({
      purpose: OtpPurpose.PHONE_CHANGE,
      new_phone: '+963911111111',
      user_id: 7,
      code_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      attempt_count: 0,
      consumed_at: null,
    }));
    expect(mocks.smsSender.sendOtp).toHaveBeenCalledWith('+963911111111', expect.stringContaining('رمز التحقق'));
  });

  it('phone change sends ultramsg success with a random code and no returned code', async () => {
    const config = { get: vi.fn((key: string) => {
      if (key === 'SMS_PROVIDER') return 'ultramsg';
      if (key === 'OTP_DEMO_CODE') return '123456';
      return undefined;
    }) } as unknown as ConfigService;
    const mocks = createService(config);
    mocks.users.findOne.mockResolvedValueOnce(makeUser()).mockResolvedValueOnce(null);
    mocks.smsSender.sendOtp.mockResolvedValue({ delivery_mode: 'whatsapp' });

    const result = await mocks.service.requestPhoneChange(7, { phone: '+963911111111' });

    expect(result.delivery_mode).toBe('whatsapp');
    expect(JSON.stringify(result)).not.toMatch(/123456|code_hash|[\"']code[\"']/i);
    const message = mocks.smsSender.sendOtp.mock.calls[0][1] as string;
    const code = message.match(/(\d{6})/)?.[1];
    expect(code).toMatch(/^\d{6}$/);
    expect(code).not.toBe('123456');
    expect(mocks.txChallenges.save).toHaveBeenCalledWith(expect.objectContaining({
      code_hash: mocks.otpService.hashCode(code as string),
    }));
  });

  it('phone change ultramsg fallback stores hash(OTP_DEMO_CODE)', async () => {
    const config = { get: vi.fn((key: string) => {
      if (key === 'SMS_PROVIDER') return 'ultramsg';
      if (key === 'SMS_FALLBACK') return 'mock';
      if (key === 'OTP_DEMO_CODE') return '123456';
      return undefined;
    }) } as unknown as ConfigService;
    const mocks = createService(config);
    mocks.users.findOne.mockResolvedValueOnce(makeUser()).mockResolvedValueOnce(null);
    mocks.smsSender.sendOtp.mockResolvedValue({ delivery_mode: 'mock' });

    const result = await mocks.service.requestPhoneChange(7, { phone: '+963911111111' });

    expect(result.delivery_mode).toBe('mock');
    expect(mocks.challenges.save).toHaveBeenCalledWith(expect.objectContaining({
      code_hash: mocks.otpService.hashCode('123456'),
    }));
  });

  it('phone change with direct SMS_PROVIDER=mock stores OTP_DEMO_CODE hash', async () => {
    const config = { get: vi.fn((key: string) => {
      if (key === 'SMS_PROVIDER') return 'mock';
      if (key === 'OTP_DEMO_CODE') return '123456';
      return undefined;
    }) } as unknown as ConfigService;
    const mocks = createService(config);
    mocks.users.findOne.mockResolvedValueOnce(makeUser()).mockResolvedValueOnce(null);
    mocks.smsSender.sendOtp.mockResolvedValue({ delivery_mode: 'mock' });

    const result = await mocks.service.requestPhoneChange(7, { phone: '+963911111111' });

    expect(result.delivery_mode).toBe('mock');
    expect(mocks.smsSender.sendOtp.mock.calls[0][1]).toContain('123456');
    expect(mocks.txChallenges.save).toHaveBeenCalledWith(expect.objectContaining({
      code_hash: mocks.otpService.hashCode('123456'),
    }));
  });

  it('increments phone-change attempts atomically on a wrong code', async () => {
    const mocks = createService();
    mocks.challenges.findOne.mockResolvedValue({
      id: 11,
      code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 1,
      consumed_at: null,
    });

    await expect(mocks.service.verifyPhoneChange(7, { phone: '+963911111111', code: '654321' }))
      .rejects.toMatchObject({ response: { code: 'INVALID_OTP' } });
    expect(mocks.dataSource.query).toHaveBeenCalledOnce();
    expect(mocks.dataSource.query).toHaveBeenCalledWith(expect.stringContaining('SET attempt_count = attempt_count + 1'), [11]);
    expect(mocks.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects the sixth phone-change attempt without incrementing', async () => {
    const mocks = createService();
    mocks.challenges.findOne.mockResolvedValue({
      id: 11,
      code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 5,
      consumed_at: null,
    });

    await expect(mocks.service.verifyPhoneChange(7, { phone: '+963911111111', code: '123456' }))
      .rejects.toMatchObject({ response: { code: 'INVALID_OTP' } });
    expect(mocks.dataSource.query).not.toHaveBeenCalled();
    expect(mocks.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects expired OTP and does not update the phone', async () => {
    const mocks = createService();
    mocks.challenges.findOne.mockResolvedValue({
      id: 11,
      code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() - 1000),
      attempt_count: 0,
      consumed_at: null,
    });

    await expect(mocks.service.verifyPhoneChange(7, { phone: '+963911111111', code: '123456' }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(mocks.txUsers.save).not.toHaveBeenCalled();
  });

  it('updates phone and consumes challenge on successful OTP', async () => {
    const mocks = createService();
    mocks.challenges.findOne.mockResolvedValue({
      id: 11,
      code_hash: mocks.otpService.hashCode('123456'),
      expires_at: new Date(Date.now() + 60_000),
      attempt_count: 1,
      consumed_at: null,
    });
    mocks.txUsers.findOne.mockResolvedValue(makeUser());

    const result = await mocks.service.verifyPhoneChange(7, { phone: '+963911111111', code: '123456' });

    expect(result.phone).toBe('+963911111111');
    expect(mocks.dataSource.transaction).toHaveBeenCalledOnce();
    expect(mocks.txUsers.save).toHaveBeenCalledWith(expect.objectContaining({ phone: '+963911111111' }));
  });

  it('changes password and revokes refresh tokens', async () => {
    const mocks = createService();
    await mocks.service.changePassword(7, {
      current_password: 'old-password',
      password: 'new-password',
      confirm_password: 'new-password',
    });

    expect(mocks.passwordService.hash).toHaveBeenCalledWith('new-password');
    expect(mocks.txUsers.save).toHaveBeenCalledWith(expect.objectContaining({ password_hash: '$argon2id$new' }));
    expect(mocks.txRefresh.update).toHaveBeenCalledWith({ user_id: 7 }, { revoked_at: expect.any(Date) });
  });

  it('rejects wrong current password and mismatched confirmation', async () => {
    const mocks = createService();
    await expect(mocks.service.changePassword(7, {
      current_password: 'old', password: 'new-password', confirm_password: 'different',
    })).rejects.toBeInstanceOf(BadRequestException);

    mocks.passwordService.verify.mockResolvedValue(false);
    await expect(mocks.service.changePassword(7, {
      current_password: 'wrong', password: 'new-password', confirm_password: 'new-password',
    })).rejects.toBeInstanceOf(BadRequestException);
  });
});
