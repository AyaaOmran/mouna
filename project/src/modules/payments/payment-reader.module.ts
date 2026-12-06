import { Module } from '@nestjs/common';
import { SubscriptionPaymentReaderService } from './subscription-payment-reader.service.js';

@Module({
  providers: [SubscriptionPaymentReaderService],
  exports: [SubscriptionPaymentReaderService],
})
export class PaymentReaderModule {}
