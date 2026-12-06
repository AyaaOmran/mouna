import { Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { OrderReviewEligibility } from '../reviews/order-review-eligibility.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';

@Injectable()
export class OrderReviewEligibilityService extends OrderReviewEligibility {
  async read(manager: EntityManager, customerId: number, orderId: number, itemIds: number[]) {
    const order = await manager.getRepository(Order).findOne({
      where: { id: orderId, customer_id: customerId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) return null;
    const [items, delivered] = await Promise.all([
      manager.getRepository(OrderItem).find({
        where: { order_id: orderId, id: In(itemIds) },
      }),
      manager.getRepository(OrderStatusHistory).findOne({
        where: { order_id: orderId, status: 'delivered' },
        order: { changed_at: 'ASC', id: 'ASC' },
      }),
    ]);
    return {
      status: order.status,
      firstDeliveredAt: delivered?.changed_at ?? null,
      items: items.map(({ id, product_id }) => ({ id, product_id })),
    };
  }
}
