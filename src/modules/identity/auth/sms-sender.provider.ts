import type { Provider } from '@nestjs/common';
import { ConfiguredSmsSender } from './configured-sms-sender.js';

export const SMS_SENDER = Symbol('SMS_SENDER');

export const smsSenderProvider: Provider = {
  provide: SMS_SENDER,
  useExisting: ConfiguredSmsSender,
};
