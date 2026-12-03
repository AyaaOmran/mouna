import { Injectable, Logger } from '@nestjs/common';

export type OtpDeliveryMode = 'whatsapp' | 'mock';

export interface OtpSendResult {
  delivery_mode: OtpDeliveryMode;
}

export interface SmsSender {
  sendOtp(phone: string, message: string): Promise<OtpSendResult>;
}

@Injectable()
export class ConsoleSmsSender implements SmsSender {
  private readonly logger = new Logger(ConsoleSmsSender.name);

  async sendOtp(_phone: string, _message: string): Promise<OtpSendResult> {
    this.logger.log('SMS delivery logged in console mode');
    return { delivery_mode: 'mock' };
  }
}

@Injectable()
export class MockSmsSender implements SmsSender {
  private readonly logger = new Logger(MockSmsSender.name);

  async sendOtp(_phone: string, _message: string): Promise<OtpSendResult> {
    this.logger.log('SMS skipped (mock)');
    return { delivery_mode: 'mock' };
  }
}

export class FallbackSmsSender implements SmsSender {
  private readonly logger = new Logger(FallbackSmsSender.name);

  constructor(
    private readonly primary: SmsSender,
    private readonly mock: SmsSender,
    private readonly timeoutMs: number,
  ) {}

  async sendOtp(phone: string, message: string): Promise<OtpSendResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.primary.sendOtp(phone, message),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('SMS timeout')), this.timeoutMs);
        }),
      ]);
      return { delivery_mode: 'whatsapp' };
    } catch {
      this.logger.warn('SMS delivery failed; using mock fallback');
      try {
        await this.mock.sendOtp(phone, message);
      } catch {
        // The fallback must never change the HTTP response.
      }
      return { delivery_mode: 'mock' };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
