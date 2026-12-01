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
