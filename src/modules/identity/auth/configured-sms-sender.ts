import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConsoleSmsSender } from './sms-sender.js';
import type { SmsSender } from './sms-sender.js';
import { UltraMsgSmsSender } from './ultramsg-sms-sender.js';

@Injectable()
export class ConfiguredSmsSender implements SmsSender {
  private readonly consoleSender = new ConsoleSmsSender();
  private readonly ultramsgSender: UltraMsgSmsSender;

  constructor(private readonly configService: ConfigService) {
    this.ultramsgSender = new UltraMsgSmsSender(configService);
  }

  async send(phone: string, message: string): Promise<void> {
    const provider = this.configService.get<string>('SMS_PROVIDER')?.trim().toLowerCase();

    if (provider === 'console') {
      await this.consoleSender.send(phone, message);
      return;
    }

    if (provider === 'ultramsg') {
      await this.ultramsgSender.send(phone, message);
      return;
    }

    throw new InternalServerErrorException({
      code: 'SMS_PROVIDER_UNAVAILABLE',
      message: 'خدمة الرسائل غير متاحة',
    });
  }
}
