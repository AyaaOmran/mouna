import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OtpSendResult, SmsSender } from './sms-sender.js';

@Injectable()
export class UltraMsgSmsSender implements SmsSender {
  constructor(private readonly configService: ConfigService) {}

  async sendOtp(phone: string, message: string): Promise<OtpSendResult> {
    const instanceId = this.configService.get<string>('ULTRAMSG_INSTANCE_ID')?.trim();
    const token = this.configService.get<string>('ULTRAMSG_TOKEN')?.trim();

    if (!instanceId || !token) {
      throw this.deliveryError();
    }

    const form = new URLSearchParams({
      token,
      to: phone,
      body: message,
    });

    let response: Response;
    try {
      response = await fetch(
        `https://api.ultramsg.com/${encodeURIComponent(instanceId)}/messages/chat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form,
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch {
      throw this.deliveryError();
    }

    if (!response.ok) {
      throw this.deliveryError();
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw this.deliveryError();
    }

    if (this.responseReportsError(payload)) {
      throw this.deliveryError();
    }

    return { delivery_mode: 'whatsapp' };
  }

  private responseReportsError(payload: unknown): boolean {
    if (!payload || typeof payload !== 'object') {
      return true;
    }

    const response = payload as Record<string, unknown>;
    if ('error' in response && response.error) return true;
    if (response.success === false) return true;
    if (response.sent === false) return true;

    if (typeof response.status === 'string') {
      const status = response.status.toLowerCase();
      if (status === 'error' || status === 'failed') return true;
    }

    return false;
  }

  private deliveryError(): InternalServerErrorException {
    return new InternalServerErrorException({
      code: 'SMS_DELIVERY_FAILED',
      message: 'تعذر إرسال الرسالة',
    });
  }
}
