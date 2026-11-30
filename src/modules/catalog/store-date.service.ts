import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StoreDate } from './seasons.controller.js';

// TODO(shared): replace this local timezone implementation with the shared configured date provider [PENDING-U3]
@Injectable()
export class StoreDateService extends StoreDate {
  private readonly formatter: Intl.DateTimeFormat;

  constructor(config: ConfigService) {
    super();
    this.formatter = new Intl.DateTimeFormat('en-US-u-ca-iso8601-nu-latn', {
      timeZone: config.get<string>('STORE_TIMEZONE') ?? 'Asia/Damascus',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }

  today(): string {
    const parts = this.formatter.formatToParts(new Date());
    const year = parts.find((part) => part.type === 'year')!.value;
    const month = parts.find((part) => part.type === 'month')!.value;
    const day = parts.find((part) => part.type === 'day')!.value;
    return `${year}-${month}-${day}`;
  }
}
