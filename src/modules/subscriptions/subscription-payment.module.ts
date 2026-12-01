import { Module } from '@nestjs/common';
import { PaymentReaderModule } from '../payments/payment-reader.module.js';
import { SubscriptionActivationService } from './subscription-activation.service.js';
import { SubscriptionPaymentService } from './subscription-payment.service.js';

@Module({
  imports: [PaymentReaderModule],
  providers: [SubscriptionActivationService, SubscriptionPaymentService],
  exports: [SubscriptionActivationService, SubscriptionPaymentService],
})
export class SubscriptionPaymentModule {}
