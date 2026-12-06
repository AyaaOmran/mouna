import type { Address } from '../identity/entities/address.entity.js';
import type { User } from '../identity/entities/user.entity.js';
import type { PaymentMethod } from '../payments/entities/payment-method.entity.js';
import type { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import type { Refund } from '../payments/entities/refund.entity.js';
import { toDeliveryZoneResponse } from '../delivery/delivery-reference.mapper.js';
import type { DeliveryPeriod } from '../delivery/entities/delivery-period.entity.js';
import type { Order } from './entities/order.entity.js';
import type { OrderEventDetail } from './entities/order-event-detail.entity.js';
import type { OrderGiftDetail } from './entities/order-gift-detail.entity.js';
import type { OrderItem } from './entities/order-item.entity.js';
import type { OrderShippingDetail } from './entities/order-shipping-detail.entity.js';
import type { OrderStatusHistory } from './entities/order-status-history.entity.js';
import {
  mapOrderToResponse,
  mapOrderToSummary,
} from './order-response.mapper.js';

function clock(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.length <= 5 ? value : value.slice(0, 5);
}

function toPublicUser(user: User) {
  return {
    id: String(user.id),
    role: user.role,
    first_name: user.first_name,
    last_name: user.last_name,
    phone: user.phone,
    status: user.status,
    created_at: user.created_at.toISOString(),
    updated_at: user.updated_at.toISOString(),
  };
}

function toGrandmaContact(grandma: Order['grandma'] | null | undefined) {
  if (!grandma) return null;
  return {
    admin_phone: grandma.admin_phone ?? null,
    order_hours_from: clock(grandma.order_hours_from),
    order_hours_to: clock(grandma.order_hours_to),
  };
}

export function toPaymentTransactionResponse(transaction: PaymentTransaction) {
  return {
    id: String(transaction.id),
    order_id:
      transaction.order_id == null ? null : String(transaction.order_id),
    subscription_id:
      transaction.subscription_id == null
        ? null
        : String(transaction.subscription_id),
    payment_method_id: String(transaction.payment_method_id),
    gateway_reference: transaction.gateway_reference,
    amount: Number(transaction.amount),
    status: transaction.status,
    failure_reason: transaction.failure_reason,
    created_at: transaction.created_at.toISOString(),
    updated_at: transaction.updated_at.toISOString(),
  };
}

export function toRefundResponse(refund: Refund) {
  return {
    id: String(refund.id),
    order_id: refund.order_id == null ? null : String(refund.order_id),
    subscription_id:
      refund.subscription_id == null ? null : String(refund.subscription_id),
    amount: Number(refund.amount),
    reason: refund.reason,
    recorded_by: String(refund.recorded_by),
    recorded_at: refund.recorded_at.toISOString(),
  };
}

export function mapAdminOrderSummary(order: Order) {
  return {
    ...mapOrderToSummary(order),
    customer: toPublicUser(order.customer),
  };
}

export function mapAdminOrder(input: {
  order: Order;
  items: OrderItem[];
  timeline: OrderStatusHistory[];
  paymentMethod: PaymentMethod | null;
  address: Address | null;
  deliveryPeriod: DeliveryPeriod | null;
  gift: OrderGiftDetail | null;
  shipping: OrderShippingDetail | null;
  event: OrderEventDetail | null;
  transactions: PaymentTransaction[];
  refunds: Refund[];
}) {
  const { transactions, refunds, ...orderPayload } = input;
  const base = mapOrderToResponse(orderPayload);
  return {
    ...base,
    customer: toPublicUser(input.order.customer),
    delivery_responsible_note: input.order.delivery_responsible_note,
    address: base.address
      ? {
          ...base.address,
          ...(input.address?.delivery_zone
            ? {
                delivery_zone: toDeliveryZoneResponse(
                  input.address.delivery_zone,
                ),
              }
            : {}),
        }
      : null,
    payment_transactions: transactions.map(toPaymentTransactionResponse),
    refunds: refunds.map(toRefundResponse),
    grandma_contact: toGrandmaContact(input.order.grandma),
  };
}
