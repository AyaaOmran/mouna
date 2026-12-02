import { Injectable, Logger } from '@nestjs/common';

export interface SmsSender {
  send(phone: string, message: string): Promise<void>;
}

@Injectable()
export class ConsoleSmsSender implements SmsSender {
  private readonly logger = new Logger(ConsoleSmsSender.name);

  async send(phone: string, message: string): Promise<void> {
    this.logger.log(`SMS to ${phone}: ${message}`);
  }
}

@Injectable()
export class MockSmsSender implements SmsSender {
  private readonly logger = new Logger(MockSmsSender.name);

  async send(_phone: string, _message: string): Promise<void> {
    this.logger.log('SMS skipped (mock)');
  }
}

export class FallbackSmsSender implements SmsSender {
  private readonly logger = new Logger(FallbackSmsSender.name);

  constructor(
    private readonly primary: SmsSender,
    private readonly mock: SmsSender,
    private readonly timeoutMs: number,
  ) {}

  async send(phone: string, message: string): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.primary.send(phone, message),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('SMS timeout')), this.timeoutMs);
        }),
      ]);
    } catch {
      this.logger.warn('SMS delivery failed; using mock fallback');
      try {
        await this.mock.send(phone, message);
      } catch {
        // The fallback must never change the HTTP response.
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
