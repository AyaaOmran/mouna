import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { TokenService } from './token.service.js';

describe('TokenService', () => {
  const jwtService = { sign: vi.fn(() => 'signed.jwt.token') } as unknown as JwtService;
  const configService = { getOrThrow: vi.fn(() => 'test-secret') } as unknown as ConfigService;
  const service = new TokenService(jwtService, configService);

  it('signs an access token for 15 minutes', () => {
    const token = service.signAccessToken({ sub: 7, role: 'customer' });

    expect(token).toBe('signed.jwt.token');
    expect(jwtService.sign).toHaveBeenCalledWith(
      { sub: 7, role: 'customer' },
      { secret: 'test-secret', expiresIn: '15m' },
    );
  });

  it('generates an opaque 32-byte refresh token', () => {
    const token = service.generateRefreshToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('stores refresh tokens as SHA-256 hashes', () => {
    const token = 'opaque-refresh-token';

    expect(service.hashRefreshToken(token)).toBe(createHash('sha256').update(token).digest('hex'));
  });
});
