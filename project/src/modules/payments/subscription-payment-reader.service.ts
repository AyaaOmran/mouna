import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';

@Injectable()
export class SubscriptionPaymentReaderService {
  hasSucceededPayment(manager: EntityManager, subscriptionId: number): Promise<boolean> {
    return manager.getRepository(PaymentTransaction).existsBy({
      subscription_id: subscriptionId,
      status: 'succeeded',
    });
  }
}
