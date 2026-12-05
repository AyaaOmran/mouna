import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { OtpDeliveryMode } from './sms-sender.js';

@Injectable()
export class OtpService {
  constructor(@Optional() private readonly configService?: ConfigService) {}

  generateCode(): string {
    if (this.getSmsProvider() === 'mock') {
      const demoCode = this.getConfiguredDemoCode();
      if (demoCode) return demoCode;
    }
    return randomInt(100000, 1000000).toString();
  }

  getConfiguredDemoCode(): string | undefined {
    const demoCode = this.configService
      ?.get<string>('OTP_DEMO_CODE')
      ?.trim();
    return demoCode && /^\d{6}$/.test(demoCode) ? demoCode : undefined;
  }

  getSmsProvider(): string {
    return this.configService
      ?.get<string>('SMS_PROVIDER')
      ?.trim()
      .toLowerCase() ?? '';
  }

  getPrimaryDeliveryMode(): OtpDeliveryMode {
    const provider = this.configService
      ?.get<string>('SMS_PROVIDER')
      ?.trim()
      .toLowerCase();
    return provider === 'mock' ? 'mock' : 'whatsapp';
  }

  // OTP codes are short-lived and SHA-256 hashed; verification uses timingSafeEqual.
  hashCode(code: string): string {
    return createHash('sha256').update(code, 'utf8').digest('hex');
  }

  verifyCode(code: string, codeHash: string): boolean {
    const candidateHash = Buffer.from(this.hashCode(code), 'utf8');
    const storedHash = Buffer.from(codeHash, 'utf8');

    return candidateHash.length === storedHash.length
      && timingSafeEqual(candidateHash, storedHash);
  }
}
