import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PaymentMethod } from './entities/payment-method.entity.js';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { Refund } from './entities/refund.entity.js';
import { PaymentMethodsModule } from './payment-methods.module.js';
import { PaymentStatusController } from './payment-status.controller.js';
import { PaymentStatusService } from './payment-status.service.js';
import { ConfigModule } from '@nestjs/config';
import { PaymentGatewayModule } from './payment-gateway.module.js';
import { SubscriptionRefundService } from './subscription-refund.service.js';
import { PaymentReaderModule } from './payment-reader.module.js';
import { SubscriptionPaymentModule } from '../subscriptions/subscription-payment.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PaymentFlowService } from './payment-flow.service.js';
import { PaymentFlowController } from './payment-flow.controller.js';

@Module({
  imports: [
    ConfigModule,
    PaymentGatewayModule,
    PaymentReaderModule,
    PaymentMethodsModule,
    SubscriptionPaymentModule,
    OrdersModule,
    IdentityModule,
    TypeOrmModule.forFeature([PaymentMethod, PaymentTransaction, Refund]),
  ],
  controllers: [PaymentStatusController, PaymentFlowController],
  providers: [PaymentStatusService, SubscriptionRefundService, PaymentFlowService],
  exports: [PaymentMethodsModule, PaymentReaderModule, PaymentStatusService, SubscriptionRefundService, PaymentGatewayModule],
})
export class PaymentsModule {}
