import { InternalServerErrorException } from '@nestjs/common';
import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConsoleSmsSender,
  FallbackSmsSender,
  MockSmsSender,
  type SmsSender,
} from './sms-sender.js';
import { UltraMsgSmsSender } from './ultramsg-sms-sender.js';

export const SMS_SENDER = Symbol('SMS_SENDER');

export const smsSenderProvider: Provider = {
  provide: SMS_SENDER,
  inject: [ConfigService],
  useFactory: (configService: ConfigService): SmsSender => {
    const provider = configService.get<string>('SMS_PROVIDER')?.trim().toLowerCase();
    const nodeEnv = configService.get<string>('NODE_ENV')?.trim().toLowerCase();

    if (nodeEnv === 'production' && (provider === 'mock' ||
      (provider === 'ultramsg' && configService.get<string>('SMS_FALLBACK')?.trim().toLowerCase() === 'mock'))) {
      throw new InternalServerErrorException({
        code: 'SMS_PROVIDER_UNAVAILABLE',
        message: 'خدمة الرسائل غير متاحة',
      });
    }

    if (provider === 'console') return new ConsoleSmsSender();
    if (provider === 'mock') return new MockSmsSender();
    if (provider === 'ultramsg') {
      const ultraMsg = new UltraMsgSmsSender(configService);
      const fallback = configService.get<string>('SMS_FALLBACK')?.trim().toLowerCase();
      if (fallback === 'mock') {
        const timeoutValue = Number(configService.get<string>('SMS_TIMEOUT_MS') ?? 3000);
        const timeoutMs = Number.isInteger(timeoutValue) && timeoutValue > 0
          ? timeoutValue
          : 3000;
        return new FallbackSmsSender(ultraMsg, new MockSmsSender(), timeoutMs);
      }
      return ultraMsg;
    }

    throw new InternalServerErrorException({
      code: 'SMS_PROVIDER_UNAVAILABLE',
      message: 'خدمة الرسائل غير متاحة',
    });
  },
};
