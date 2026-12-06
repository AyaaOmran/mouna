import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Subscription } from './entities/subscription.entity.js';

@Injectable()
export class SubscriptionPaymentService {
  async lock(manager: EntityManager, id: number): Promise<Subscription> {
    const subscription = await manager.getRepository(Subscription).findOne({
      where: { id }, lock: { mode: 'pessimistic_write' },
    });
    if (!subscription) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الاشتراك غير موجود' });
    return subscription;
  }

  async lockForCustomer(manager: EntityManager, id: number, customerId: number): Promise<Subscription> {
    const subscription = await manager.getRepository(Subscription).findOne({
      where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' },
    });
    if (!subscription) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الاشتراك غير موجود' });
    if (subscription.status !== 'pending_payment' || !subscription.payment_deadline || subscription.payment_deadline <= new Date()) {
      throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن دفع هذا الاشتراك' });
    }
    return subscription;
  }
}
