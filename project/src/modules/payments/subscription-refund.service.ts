import { ConflictException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { Refund } from './entities/refund.entity.js';

function cents(value: string): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}

@Injectable()
export class SubscriptionRefundService {
  // The caller must lock the parent subscription before invoking this method.
  async record(manager: EntityManager, subscriptionId: number, actorId: number, amount: string, reason: string): Promise<Refund> {
    const payments = await manager.getRepository(PaymentTransaction).findBy({ subscription_id: subscriptionId, status: 'succeeded' });
    const refunds = manager.getRepository(Refund);
    const previous = await refunds.findBy({ subscription_id: subscriptionId });
    const captured = payments.reduce((sum, payment) => sum + cents(payment.amount), 0n);
    const refunded = previous.reduce((sum, refund) => sum + cents(refund.amount), 0n);
    if (cents(amount) <= 0n || cents(amount) > captured - refunded) {
      throw new ConflictException({ code: 'CONFLICT', message: 'مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي' });
    }
    return refunds.save(refunds.create({
      order_id: null, subscription_id: subscriptionId, amount, reason,
      recorded_by: actorId, recorded_at: new Date(),
    }));
  }
}
