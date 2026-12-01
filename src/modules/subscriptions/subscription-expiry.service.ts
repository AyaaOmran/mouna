import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SubscriptionPaymentReaderService } from '../payments/subscription-payment-reader.service.js';
import { Subscription } from './entities/subscription.entity.js';

@Injectable()
export class SubscriptionExpiryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly payments: SubscriptionPaymentReaderService,
  ) {}

  async expire(subscriptionId: number, now?: Date): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Subscription);
      const subscription = await repository.findOne({
        where: { id: subscriptionId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!subscription || subscription.status !== 'pending_payment' ||
          !subscription.payment_deadline || subscription.payment_deadline > (now ?? new Date())) {
        return false;
      }
      if (await this.payments.hasSucceededPayment(manager, subscription.id)) return false;
      subscription.status = 'cancelled';
      await repository.save(subscription);
      return true;
    });
  }
}
