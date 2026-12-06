import type { EntityManager } from 'typeorm';
import type { OrderStatus } from '../orders/entities/order-enums.js';

export abstract class OrderReviewEligibility {
  // TODO(dev3): Bind the OrdersService export that reads the owned order and requested member items using this manager. [PENDING-G8]
  abstract read(
    manager: EntityManager,
    customerId: number,
    orderId: number,
    itemIds: number[],
  ): Promise<{
    status: OrderStatus;
    firstDeliveredAt: Date | null;
    items: { id: number; product_id: number }[];
  } | null>;
}

const reviewWindowMs = 7 * 24 * 60 * 60 * 1000;

export function reviewDeadline(firstDeliveredAt: Date | null): Date | null {
  return firstDeliveredAt && new Date(firstDeliveredAt.getTime() + reviewWindowMs);
}

export function isReviewWindowOpen(deadline: Date, now: Date): boolean {
  return now.getTime() < deadline.getTime();
}
