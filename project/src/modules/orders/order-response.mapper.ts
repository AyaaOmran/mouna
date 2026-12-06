import type { Address } from '../identity/entities/address.entity.js';
import type { PaymentMethod } from '../payments/entities/payment-method.entity.js';
import { toPaymentMethodResponse } from '../payments/payment-method.mapper.js';
import type { Order } from './entities/order.entity.js';
import type { OrderItem } from './entities/order-item.entity.js';
import type { toReviewResponse } from '../reviews/review-response.js';
import type { OrderStatusHistory } from './entities/order-status-history.entity.js';
import type { DeliveryPeriod } from '../delivery/entities/delivery-period.entity.js';
import type { OrderGiftDetail } from './entities/order-gift-detail.entity.js';
import type { OrderShippingDetail } from './entities/order-shipping-detail.entity.js';
import type { OrderEventDetail } from './entities/order-event-detail.entity.js';
import type { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import type { Refund } from '../payments/entities/refund.entity.js';
import {
  toDeliveryZoneResponse,
  toShippingCountryResponse,
} from '../delivery/delivery-reference.mapper.js';

export function toCustomerPaymentTransactionResponse(
  transaction: PaymentTransaction,
) {
  return {
    id: String(transaction.id),
    order_id:
      transaction.order_id == null ? null : String(transaction.order_id),
    subscription_id:
      transaction.subscription_id == null
        ? null
        : String(transaction.subscription_id),
    payment_method_id: String(transaction.payment_method_id),
    amount: Number(transaction.amount),
    status: transaction.status,
    failure_reason: transaction.failure_reason,
    created_at: transaction.created_at.toISOString(),
    updated_at: transaction.updated_at.toISOString(),
  };
}

export function toCustomerRefundResponse(refund: Refund) {
  return {
    id: String(refund.id),
    order_id: refund.order_id == null ? null : String(refund.order_id),
    subscription_id:
      refund.subscription_id == null ? null : String(refund.subscription_id),
    amount: Number(refund.amount),
    reason: refund.reason,
    recorded_at: refund.recorded_at.toISOString(),
  };
}

function deliveryPeriodResponse(period: DeliveryPeriod | null | undefined) {
  if (!period) {
    return null;
  }
  const start =
    period.startTime.length <= 5 ? period.startTime : period.startTime.slice(0, 5);
  const end = period.endTime.length <= 5 ? period.endTime : period.endTime.slice(0, 5);
  return {
    id: String(period.id),
    name: period.name,
    start_time: start,
    end_time: end,
  };
}

function addressResponse(address: Address | null | undefined) {
  if (!address) {
    return null;
  }
  return {
    id: String(address.id),
    city: address.city,
    street: address.street,
    access_details: address.access_details,
    delivery_zone_id: String(address.delivery_zone_id),
    phone: address.phone,
    is_default: address.is_default,
    created_at: address.created_at.toISOString(),
    updated_at: address.updated_at.toISOString(),
    deleted_at: address.deleted_at?.toISOString() ?? null,
  };
}

export function mapOrderToSummary(order: Order) {
  return {
    id: String(order.id),
    order_type: order.order_type,
    is_scheduled: order.is_scheduled,
    is_gift: order.is_gift,
    status: order.status,
    payment_status: order.payment_status,
    total_amount: Number(order.total_amount),
    grandma: {
      id: String(order.grandma_id),
      name: order.grandma?.name ?? '',
    },
    delivery_date: order.delivery_date,
    created_at: order.created_at.toISOString(),
    updated_at: order.updated_at.toISOString(),
  };
}

export function mapOrderToResponse(input: {
  order: Order;
  items: OrderItem[];
  timeline: OrderStatusHistory[];
  paymentMethod: PaymentMethod | null;
  address: Address | null;
  deliveryPeriod: DeliveryPeriod | null;
  gift: OrderGiftDetail | null;
  shipping: OrderShippingDetail | null;
  event: OrderEventDetail | null;
  reviews?: Map<number, ReturnType<typeof toReviewResponse>>;
  reviewDeadline?: Date | null;
  reviewWindowOpen?: boolean;
  payment_transactions?: ReturnType<typeof toCustomerPaymentTransactionResponse>[];
  refunds?: ReturnType<typeof toCustomerRefundResponse>[];
}) {
  const { order } = input;
  return {
    id: String(order.id),
    order_type: order.order_type,
    is_scheduled: order.is_scheduled,
    is_gift: order.is_gift,
    status: order.status,
    payment_status: order.payment_status,
    total_amount: Number(order.total_amount),
    grandma: {
      id: String(order.grandma_id),
      name: order.grandma?.name ?? '',
    },
    delivery_date: order.delivery_date,
    created_at: order.created_at.toISOString(),
    updated_at: order.updated_at.toISOString(),
    items: input.items.map((item) => ({
      id: String(item.id),
      product_id: String(item.product_id),
      product_name: item.product_name,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      review: input.reviews?.get(item.id) ?? null,
      can_review: Boolean(input.reviewWindowOpen && !input.reviews?.has(item.id)),
    })),
    payment_method: input.paymentMethod
      ? toPaymentMethodResponse(input.paymentMethod)
      : null,
    address: addressResponse(input.address),
    delivery_period: deliveryPeriodResponse(input.deliveryPeriod),
    prepare_start_date: order.prepare_start_date,
    subtotal: Number(order.subtotal),
    fee_amount: Number(order.fee_amount),
    customer_notes: order.customer_notes,
    cancel_reason: order.cancel_reason,
    can_cancel: order.status === 'pending',
    cancel_deadline: null,
    shipping: input.shipping
      ? {
          shipping_country: toShippingCountryResponse(input.shipping.shipping_country),
          shipping_city_id:
            input.shipping.shipping_city_id == null
              ? null
              : String(input.shipping.shipping_city_id),
          recipient_city: input.shipping.recipient_city,
          recipient_name: input.shipping.recipient_name,
          recipient_phone: input.shipping.recipient_phone,
          recipient_address: input.shipping.recipient_address,
          preferred_send_date: input.shipping.preferred_send_date,
          shipping_notes: input.shipping.shipping_notes,
          shipping_company_name: input.shipping.shipping_company_name,
          tracking_number: input.shipping.tracking_number,
        }
      : null,
    event: input.event
      ? {
          event_type: input.event.event_type,
          event_date: input.event.event_date,
          event_time:
            input.event.event_time.length <= 5
              ? input.event.event_time
              : input.event.event_time.slice(0, 5),
          guests_count: input.event.guests_count,
          delivery_zone: toDeliveryZoneResponse(input.event.delivery_zone),
          event_address: input.event.event_address,
          contact_phone: input.event.contact_phone,
          special_notes: input.event.special_notes,
        }
      : null,
    gift: input.gift
      ? {
          recipient_name: input.gift.recipient_name,
          recipient_phone: input.gift.recipient_phone,
          recipient_delivery_zone:
            input.gift.recipient_delivery_zone == null
              ? null
              : toDeliveryZoneResponse(input.gift.recipient_delivery_zone),
          recipient_address: input.gift.recipient_address,
          wrapping_type: input.gift.wrapping_type,
          card_message: input.gift.card_message,
          sender_name: input.gift.sender_name,
          hide_sender: input.gift.hide_sender,
        }
      : null,
    timeline: input.timeline.map((entry) => ({
      id: String(entry.id),
      status: entry.status,
      changed_by:
        entry.changed_by == null ? null : String(entry.changed_by),
      changed_at: entry.changed_at.toISOString(),
      note: entry.note,
    })),
    payment_transactions: input.payment_transactions ?? [],
    refunds: input.refunds ?? [],
    review_deadline: input.reviewDeadline?.toISOString() ?? null,
  };
}
