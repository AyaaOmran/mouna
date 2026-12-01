import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubscriptionCancellationRequest } from './entities/subscription-cancellation-request.entity.js';
import { SubscriptionDelivery } from './entities/subscription-delivery.entity.js';
import { SubscriptionPlan } from './entities/subscription-plan.entity.js';
import { Subscription } from './entities/subscription.entity.js';
import { ProductsModule } from '../catalog/products.module.js';
import { ActivityLogModule } from '../identity/activity-log.module.js';
import { SubscriptionPlansService } from './subscription-plans.service.js';
import { AdminSubscriptionPlansController, PublicSubscriptionPlansController } from './subscription-plans.controller.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SubscriptionExpiryService } from './subscription-expiry.service.js';
import { BullModule } from '@nestjs/bullmq';
import { SubscriptionExpiryProcessor, SubscriptionExpiryQueue } from './subscription-expiry-queue.service.js';
import { IdentityModule } from '../identity/identity.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CustomerSubscriptionsService } from './customer-subscriptions.service.js';
import { CustomerSubscriptionsController } from './customer-subscriptions.controller.js';
import { AdminSubscriptionDeliveriesService } from './admin-subscription-deliveries.service.js';
import { AdminSubscriptionDeliveriesController } from './admin-subscription-deliveries.controller.js';
import { AdminSubscriptionCancellationsService } from './admin-subscription-cancellations.service.js';
import { AdminSubscriptionCancellationsController } from './admin-subscription-cancellations.controller.js';
import { AdminSubscriptionsService } from './admin-subscriptions.service.js';
import { AdminSubscriptionsController } from './admin-subscriptions.controller.js';
import { SubscriptionPaymentModule } from './subscription-payment.module.js';

@Module({
  imports: [
    ProductsModule,
    PaymentsModule,
    IdentityModule,
    CatalogModule,
    SubscriptionPaymentModule,
    BullModule.registerQueue({ name: 'payments' }),
    ActivityLogModule,
    TypeOrmModule.forFeature([
      SubscriptionPlan,
      Subscription,
      SubscriptionDelivery,
      SubscriptionCancellationRequest,
    ]),
  ],
  providers: [SubscriptionPlansService, SubscriptionExpiryService, SubscriptionExpiryQueue, SubscriptionExpiryProcessor, CustomerSubscriptionsService, AdminSubscriptionDeliveriesService, AdminSubscriptionCancellationsService, AdminSubscriptionsService],
  controllers: [PublicSubscriptionPlansController, AdminSubscriptionPlansController, CustomerSubscriptionsController, AdminSubscriptionDeliveriesController, AdminSubscriptionCancellationsController, AdminSubscriptionsController],
  exports: [SubscriptionPlansService, SubscriptionExpiryService, SubscriptionPaymentModule],
})
export class SubscriptionsModule {}
