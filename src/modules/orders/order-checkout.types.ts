import type { CheckoutProductSnapshot, CheckoutStockLine } from '../catalog/products.service.js';
import type { DeliveryPeriodSlice } from '../delivery/delivery-availability.types.js';
import type { EventType, OrderType } from './entities/order-enums.js';

export type ResolvedShippingDetail = {
  shipping_country_id: number;
  shipping_city_id: number;
  recipient_city: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  preferred_send_date: string;
  shipping_notes?: string;
};

export type OrderPreviewResponse = {
  order_type: OrderType;
  grandma: { id: string; name: string };
  is_scheduled: boolean;
  scheduling_required: boolean;
  delivery_date: string | null;
  delivery_period: DeliveryPeriodSlice | null;
  prepare_start_date: string | null;
  items: Array<{
    product_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal: number;
  fee_amount: number;
  total_amount: number;
};

export type ResolvedCheckout = {
  preview: OrderPreviewResponse;
  stockLines: CheckoutStockLine[];
  productIds: number[];
  maxLeadTimeDays: number;
  addressId: number | null;
  deliveryDate: string | null;
  deliveryPeriodId: number | null;
  feeAmount: number;
  isGift: boolean;
  customerNotes: string | null;
  shippingDetail: ResolvedShippingDetail | null;
  eventDetail: {
    event_type: EventType;
    event_date: string;
    event_time: string;
    guests_count: number;
    delivery_zone_id: number;
    event_address: string;
    contact_phone: string;
    special_notes: string | null;
  } | null;
  giftDetail: {
    recipient_name: string | null;
    recipient_phone: string | null;
    recipient_delivery_zone_id: number | null;
    recipient_address: string | null;
    wrapping_type: string;
    card_message: string | null;
    sender_name: string | null;
    hide_sender: boolean;
  } | null;
  snapshotsByProductId: Map<number, CheckoutProductSnapshot>;
};