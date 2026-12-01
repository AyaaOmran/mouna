import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MockPaymentGateway } from './mock-payment-gateway.js';
import { PaymentGateway, UnconfiguredPaymentGateway } from './payment-gateway.js';

@Module({
  imports: [ConfigModule],
  providers: [{
    provide: PaymentGateway,
    inject: [ConfigService],
    useFactory: (config: ConfigService) => {
      if (config.get<string>('PAYMENT_PROVIDER') === 'mock') {
        if (!['development', 'test'].includes(config.get<string>('NODE_ENV') ?? '')) {
          throw new Error('Mock payments are limited to development and test');
        }
        const secret = config.get<string>('MOCK_PAYMENT_SECRET');
        if (!secret || secret.length < 32) throw new Error('MOCK_PAYMENT_SECRET must contain at least 32 characters');
        return new MockPaymentGateway(config);
      }
      return new UnconfiguredPaymentGateway();
    },
  }],
  exports: [PaymentGateway],
})
export class PaymentGatewayModule {}
