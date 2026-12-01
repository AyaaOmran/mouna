import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { SubscriptionRemindersProcessor, SubscriptionRemindersService } from './subscription-reminders.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: 'notifications' })],
  providers: [SubscriptionRemindersProcessor, SubscriptionRemindersService],
})
export class SubscriptionRemindersModule {}
