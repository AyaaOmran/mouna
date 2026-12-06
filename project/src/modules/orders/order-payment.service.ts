import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { NotificationWriter } from '../identity/notification-writer.service.js';
import { Order } from './entities/order.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';

@Injectable()
export class OrderPaymentService {
  constructor(private readonly notifications: NotificationWriter) {}

  async lock(manager: EntityManager, id: number): Promise<Order> {
    const order = await manager.getRepository(Order).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الطلب غير موجود' });
    return order;
  }

  async lockForCustomer(manager: EntityManager, id: number, customerId: number): Promise<Order> {
    const order = await manager.getRepository(Order).findOne({
      where: { id, customer_id: customerId }, lock: { mode: 'pessimistic_write' },
    });
    if (!order) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الطلب غير موجود' });
    if (order.status !== 'pending' || order.payment_status !== 'unpaid') {
      throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن دفع هذا الطلب' });
    }
    return order;
  }

  async confirmPaid(manager: EntityManager, order: Order): Promise<void> {
    if (order.status === 'cancelled') return;
    if (order.status !== 'pending' || order.payment_status !== 'unpaid') {
      throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن تأكيد دفع هذا الطلب' });
    }
    order.status = 'confirmed';
    order.payment_status = 'paid';
    await manager.getRepository(Order).save(order);
    const history = manager.getRepository(OrderStatusHistory);
    await history.save(history.create({ order_id: order.id, status: 'confirmed', changed_by: null, note: null }));
    await this.notifications.orderConfirmed(manager, order.customer_id, order.id);
  }
}
