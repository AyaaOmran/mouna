import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { OtpService } from './otp.service.js';
import { UserRole, UserStatus } from '../entities/user.entity.js';

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    role: UserRole.CUSTOMER,
    status: UserStatus.ACTIVE,
    first_name: 'سارة',
    last_name: 'علي',
    phone: '+963900000000',
    password_hash: '$argon2id$hash',
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createSessionMocks() {
  const user = makeUser();
  const userRepository = {
    findOne: vi.fn().mockResolvedValue(user),
  };
  const refreshRepository = {
    findOne: vi.fn(),
    save: vi.fn(async (value: Record<string, unknown>) => value),
    create: vi.fn((value: Record<string, unknown>) => value),
    update: vi.fn().mockResolvedValue(undefined),
  };
  const transactionRefreshRepository = {
    create: vi.fn((value: Record<string, unknown>) => value),
    save: vi.fn(async (value: Record<string, unknown>) => ({ id: 99, ...value })),
  };
  const managerQuery = vi.fn(async (sql: string) => {
    if (sql.includes('SELECT id FROM token_chain')) return [{ id: 99 }];
    if (sql.includes('FOR UPDATE')) return [{
      id: 99,
      user_id: 7,
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: null,
      replaced_by_id: null,
    }];
    return [];
  });
  const dataSource = {
    transaction: vi.fn(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn(() => transactionRefreshRepository),
      query: managerQuery,
    })),
  };
  const passwordService = {
    verify: vi.fn().mockResolvedValue(true),
  };
  const tokenService = {
    generateRefreshToken: vi.fn(() => 'new-refresh-token'),
    hashRefreshToken: vi.fn((token: string) => `hash:${token}`),
    signAccessToken: vi.fn(() => 'signed-access-token'),
  };
  const service = new AuthService(
    userRepository as never,
    { findOne: vi.fn(), delete: vi.fn(), save: vi.fn(), create: vi.fn() } as never,
    refreshRepository as never,
    passwordService as never,
    new OtpService(),
    tokenService as never,
    { sendOtp: vi.fn().mockResolvedValue({ delivery_mode: 'whatsapp' }) },
    dataSource as never,
  );

  return {
    service,
    user,
    userRepository,
    refreshRepository,
    transactionRefreshRepository,
    dataSource,
    managerQuery,
    passwordService,
    tokenService,
  };
}

describe('AuthService login and sessions', () => {
  it('logs in and stores only the refresh-token hash', async () => {
    const mocks = createSessionMocks();

    const result = await mocks.service.login({
      phone: '+963900000000',
      password: 'password123',
    });

    expect(mocks.passwordService.verify).toHaveBeenCalledWith('$argon2id$hash', 'password123');
    expect(mocks.refreshRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 7,
      token_hash: 'hash:new-refresh-token',
    }));
    expect(result).toMatchObject({
      access_token: 'signed-access-token',
      refresh_token: 'new-refresh-token',
      token_type: 'Bearer',
    });
  });

  it('returns the same 401 response for wrong passwords', async () => {
    const mocks = createSessionMocks();
    mocks.passwordService.verify.mockResolvedValue(false);

    await expect(mocks.service.login({
      phone: '+963900000000',
      password: 'wrong-password',
    })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns 403 for a disabled account', async () => {
    const mocks = createSessionMocks();
    mocks.userRepository.findOne.mockResolvedValue(makeUser({ status: UserStatus.DISABLED }));

    await expect(mocks.service.login({
      phone: '+963900000000',
      password: 'password123',
    })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rotates a refresh token in one transaction', async () => {
    const mocks = createSessionMocks();
    const oldToken = {
      id: 12,
      user_id: 7,
      token_hash: 'hash:old-refresh-token',
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: null,
      replaced_by_id: null,
      user: mocks.user,
    };
    mocks.refreshRepository.findOne.mockResolvedValue(oldToken);

    const result = await mocks.service.refresh({ refresh_token: 'old-refresh-token' });

    expect(mocks.dataSource.transaction).toHaveBeenCalledOnce();
    expect(mocks.transactionRefreshRepository.save).toHaveBeenCalledTimes(2);
    expect(mocks.transactionRefreshRepository.save).toHaveBeenLastCalledWith(expect.objectContaining({
      revoked_at: expect.any(Date),
      replaced_by_id: 99,
    }));
    expect(result.refresh_token).toBe('new-refresh-token');
  });

  it('allows reuse of a just-rotated token within the grace window', async () => {
    const mocks = createSessionMocks();
    mocks.refreshRepository.findOne.mockResolvedValue({
      id: 12,
      user_id: 7,
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: new Date(),
      replaced_by_id: 99,
    });

    const result = await mocks.service.refresh({ refresh_token: 'rotated-token' });

    expect(result.refresh_token).toBe('new-refresh-token');
  });

  it('rejects an explicitly logged-out token immediately', async () => {
    const mocks = createSessionMocks();
    mocks.refreshRepository.findOne.mockResolvedValue({
      id: 12,
      user_id: 7,
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: new Date(),
      replaced_by_id: null,
    });

    await expect(mocks.service.refresh({ refresh_token: 'logged-out-token' }))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('revokes only the affected chain after the grace window', async () => {
    const mocks = createSessionMocks();
    mocks.refreshRepository.findOne.mockResolvedValue({
      id: 12,
      user_id: 7,
      expires_at: new Date(Date.now() + 60_000),
      revoked_at: new Date(Date.now() - 61_000),
      replaced_by_id: 99,
    });

    await expect(mocks.service.refresh({ refresh_token: 'old-rotated-token' }))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(mocks.managerQuery).toHaveBeenCalledWith(
      expect.stringContaining('WITH RECURSIVE token_chain'),
      [12],
    );
  });

  it('rejects expired refresh tokens', async () => {
    const mocks = createSessionMocks();
    mocks.refreshRepository.findOne.mockResolvedValue({
      id: 12,
      user_id: 7,
      expires_at: new Date(Date.now() - 60_000),
      revoked_at: null,
    });

    await expect(mocks.service.refresh({ refresh_token: 'expired-token' }))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('revokes a known logout token and silently succeeds for unknown tokens', async () => {
    const mocks = createSessionMocks();
    const token = { id: 12, user_id: 7, revoked_at: null };
    mocks.refreshRepository.findOne.mockResolvedValue(token);

    await expect(mocks.service.logout({ refresh_token: 'known-token' }, 7)).resolves.toBeUndefined();
    expect(mocks.refreshRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      revoked_at: expect.any(Date),
    }));

    mocks.refreshRepository.findOne.mockResolvedValue(null);
    await expect(mocks.service.logout({ refresh_token: 'unknown-token' }, 7)).resolves.toBeUndefined();

    mocks.refreshRepository.findOne.mockResolvedValue({ id: 13, user_id: 8, revoked_at: null });
    await expect(mocks.service.logout({ refresh_token: 'other-user-token' }, 7)).resolves.toBeUndefined();
    expect(mocks.refreshRepository.save).toHaveBeenCalledTimes(1);
  });
});
