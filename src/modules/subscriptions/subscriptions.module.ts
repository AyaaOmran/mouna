import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubscriptionCancellationRequest } from './entities/subscription-cancellation-request.entity.js';
import { SubscriptionDelivery } from './entities/subscription-delivery.entity.js';
import { SubscriptionPlan } from './entities/subscription-plan.entity.js';
import { Subscription } from './entities/subscription.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionPlan,
      Subscription,
      SubscriptionDelivery,
      SubscriptionCancellationRequest,
    ]),
  ],
})
export class SubscriptionsModule {}