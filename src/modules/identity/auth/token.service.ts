import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';

export interface AccessTokenPayload {
  sub: number | string;
  role?: string;
  [key: string]: unknown;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  signAccessToken(payload: AccessTokenPayload): string {
    const secret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    return this.jwtService.sign(payload, { secret, expiresIn: '15m' });
  }

  verifyAccessToken(token: string): AccessTokenPayload & { exp?: number } {
    return this.jwtService.verify<AccessTokenPayload & { exp?: number }>(token, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      algorithms: ['HS256'],
    });
  }

  generateRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  generateResetToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }
}
