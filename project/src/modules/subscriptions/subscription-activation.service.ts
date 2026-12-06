import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { SubscriptionPaymentReaderService } from '../payments/subscription-payment-reader.service.js';
import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionDelivery } from './entities/subscription-delivery.entity.js';
import { SubscriptionPlan } from './entities/subscription-plan.entity.js';

function deliveryDate(startDate: string, type: SubscriptionPlan['plan_type'], index: number): string {
  const [year, month, day] = startDate.split('-').map(Number) as [number, number, number];
  if (type === 'weekly') {
    const date = new Date(Date.UTC(year, month - 1, day + index * 7));
    return date.toISOString().slice(0, 10);
  }
  const targetMonth = month - 1 + index * 3;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

@Injectable()
export class SubscriptionActivationService {
  constructor(private readonly payments: SubscriptionPaymentReaderService) {}

  // The caller must lock the subscription before recording payment in this transaction.
  async activatePaid(manager: EntityManager, subscriptionId: number, now?: Date): Promise<boolean> {
    const subscriptions = manager.getRepository(Subscription);
    const subscription = await subscriptions.findOne({
      where: { id: subscriptionId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!subscription || subscription.status !== 'pending_payment') return false;
    if (!await this.payments.hasSucceededPayment(manager, subscription.id)) return false;
    if (!subscription.payment_deadline || subscription.payment_deadline <= (now ?? new Date())) {
      subscription.status = 'cancelled';
      await subscriptions.save(subscription);
      return false;
    }

    const plan = await manager.getRepository(SubscriptionPlan).findOneOrFail({
      where: { id: subscription.plan_id },
      lock: { mode: 'pessimistic_read' },
    });
    const deliveries = manager.getRepository(SubscriptionDelivery);
    for (let first = 0; first < plan.deliveries_count; first += 500) {
      const count = Math.min(500, plan.deliveries_count - first);
      await deliveries.insert(Array.from({ length: count }, (_, offset) => ({
        subscription_id: subscription.id,
        delivery_date: deliveryDate(subscription.start_date, plan.plan_type, first + offset),
        status: 'scheduled' as const,
      })));
    }
    subscription.status = 'active';
    await subscriptions.save(subscription);
    return true;
  }
}
