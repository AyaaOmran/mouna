export const ORDER_TYPES = ['regular', 'shipping', 'event'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'] as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number];

export const EVENT_TYPES = [
  'wedding',
  'engagement',
  'graduation',
  'birthday',
  'gathering',
  'company_event',
  'other',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];