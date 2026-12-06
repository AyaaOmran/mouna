import { In, type FindOptionsWhere } from 'typeorm';
import type { Order } from './entities/order.entity.js';
import type { OrderStatus } from './entities/order-enums.js';

export const ORDER_LIST_STATUS_GROUPS = [
  'all',
  'in_progress',
  'completed',
  'cancelled_or_rejected',
] as const;
export type OrderListStatusGroup = (typeof ORDER_LIST_STATUS_GROUPS)[number];

const IN_PROGRESS_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'out_for_delivery',
];

/** Swagger `status_group` tab filter for `GET /orders`. */
export function orderListStatusWhere(
  group: OrderListStatusGroup,
): Pick<FindOptionsWhere<Order>, 'status'> | Record<string, never> {
  switch (group) {
    case 'in_progress':
      return { status: In(IN_PROGRESS_STATUSES) };
    case 'completed':
      return { status: 'delivered' };
    case 'cancelled_or_rejected':
      return { status: 'cancelled' };
    default:
      return {};
  }
}