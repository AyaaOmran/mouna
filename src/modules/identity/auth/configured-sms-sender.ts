import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConsoleSmsSender,
  FallbackSmsSender,
  MockSmsSender,
  type SmsSender,
} from './sms-sender.js';
import { UltraMsgSmsSender } from './ultramsg-sms-sender.js';

@Injectable()
export class ConfiguredSmsSender implements SmsSender {
  private readonly sender: SmsSender;

  constructor(configService: ConfigService) {
    const provider = configService.get<string>('SMS_PROVIDER')?.trim().toLowerCase();

    if (provider === 'console') {
      this.sender = new ConsoleSmsSender();
    } else if (provider === 'mock') {
      this.sender = new MockSmsSender();
    } else if (provider === 'ultramsg') {
      const ultraMsg = new UltraMsgSmsSender(configService);
      if (configService.get<string>('SMS_FALLBACK')?.trim().toLowerCase() === 'mock') {
        const timeoutValue = Number(configService.get<string>('SMS_TIMEOUT_MS') ?? 3000);
        const timeoutMs = Number.isInteger(timeoutValue) && timeoutValue > 0
          ? timeoutValue
          : 3000;
        this.sender = new FallbackSmsSender(ultraMsg, new MockSmsSender(), timeoutMs);
      } else {
        this.sender = ultraMsg;
      }
    } else {
      throw new InternalServerErrorException({
        code: 'SMS_PROVIDER_UNAVAILABLE',
        message: 'خدمة الرسائل غير متاحة',
      });
    }
  }

  async send(phone: string, message: string): Promise<void> {
    await this.sender.send(phone, message);
  }
}
