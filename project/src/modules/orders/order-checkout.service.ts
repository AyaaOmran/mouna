import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ProductsService,
  type CheckoutProductSnapshot,
} from '../catalog/products.service.js';
import { DeliveryAvailabilityService } from '../delivery/delivery-availability.service.js';
import {
  addCalendarDays,
  compareCalendarDates,
  getDamascusCalendarDate,
} from '../delivery/delivery-availability.calendar.js';
import { DeliveryReferenceService } from '../delivery/delivery-reference.service.js';
import type { DeliveryPeriodSlice } from '../delivery/delivery-availability.types.js';
import { AddressesService } from '../identity/addresses/addresses.service.js';
import type { CheckoutRequestDto } from './dto/checkout-request.dto.js';
import { roundMoneyHalfUp } from './checkout-money.js';
import { orderValidationFailed, type OrderValidationDetail } from './order-validation.js';
import type { OrderType } from './entities/order-enums.js';
import type { ResolvedCheckout, OrderPreviewResponse } from './order-checkout.types.js';

@Injectable()
export class OrderCheckoutService {
  constructor(
    private readonly products: ProductsService,
    private readonly addresses: AddressesService,
    private readonly deliveryReference: DeliveryReferenceService,
    private readonly deliveryAvailability: DeliveryAvailabilityService,
  ) {}

  async resolveCheckout(
    customerId: number,
    input: CheckoutRequestDto,
  ): Promise<ResolvedCheckout> {
    const isGift = input.is_gift === true;
    this.assertOrderShape(input, isGift);

    const aggregated = this.aggregateItems(input.items);
    const productIds = [...aggregated.keys()];
    let snapshots: CheckoutProductSnapshot[];
    try {
      snapshots = await this.products.loadForCheckoutPreview(productIds);
    } catch (error) {
      if (error instanceof NotFoundException) {
        orderValidationFailed([
          {
            field: 'items',
            code: 'PRODUCT_NOT_AVAILABLE',
            message: 'أحد المنتجات غير متوفر',
          },
        ]);
      }
      throw error;
    }
    const byId = new Map(snapshots.map((row) => [row.id, row]));

    const details: OrderValidationDetail[] = [];
    let grandmaId: number | null = null;

    for (const [index, item] of input.items.entries()) {
      const product = byId.get(item.product_id);
      if (!product) {
        details.push({
          field: `items[${index}].product_id`,
          code: 'PRODUCT_NOT_AVAILABLE',
          message: 'المنتج غير متوفر',
        });
        continue;
      }
      if (product.status !== 'active') {
        details.push({
          field: `items[${index}].product_id`,
          code: 'PRODUCT_NOT_AVAILABLE',
          message: 'المنتج غير متوفر للبيع',
        });
      }
      if (!this.channelAllowed(input.order_type, product)) {
        details.push({
          field: `items[${index}].product_id`,
          code: 'CHANNEL_NOT_ALLOWED',
          message: 'المنتج غير متاح لهذا النوع من الطلب',
        });
      }
      if (grandmaId === null) {
        grandmaId = product.grandma_id;
      } else if (grandmaId !== product.grandma_id) {
        details.push({
          field: `items[${index}].product_id`,
          code: 'MULTIPLE_GRANDMAS',
          message: 'يجب أن تكون كل المنتجات من جدة واحدة',
        });
      }
      if (product.grandma_status !== 'active') {
        details.push({
          field: `items[${index}].product_id`,
          code: 'GRANDMA_UNAVAILABLE',
          message: 'الجدة غير متاحة حالياً',
        });
      }
    }

    for (const [productId, needed] of aggregated) {
      const product = byId.get(productId);
      if (!product || product.fulfillment_type !== 'ready') {
        continue;
      }
      const stock = product.stock ?? 0;
      if (stock < needed) {
        details.push({
          field: 'items',
          code: 'OUT_OF_STOCK',
          message: 'الكمية المطلوبة غير متوفرة في المخزون',
        });
        break;
      }
    }

    if (details.length) {
      orderValidationFailed(details);
    }

    const schedulingRequired = snapshots.some(
      (product) => product.fulfillment_type === 'made_to_order',
    );

    const maxLeadTimeDays = snapshots.reduce(
      (max, product) => Math.max(max, product.lead_time_days ?? 0),
      0,
    );

    const stockLines = [...aggregated.entries()].map(([productId, quantity]) => ({
      productId,
      quantity,
    }));

    let feeAmount = 0;
    let addressId: number | null = null;
    let resolvedRecipientCity: string | null = null;

    if (input.order_type === 'regular') {
      if (isGift) {
        if (!input.gift) {
          orderValidationFailed([
            {
              field: 'gift',
              code: 'ORDER_VALIDATION_FAILED',
              message: 'تفاصيل الهدية مطلوبة',
            },
          ]);
        }
        const gift = input.gift;
        if (
          !gift.recipient_name?.trim() ||
          !gift.recipient_phone?.trim() ||
          !gift.recipient_delivery_zone_id ||
          !gift.recipient_address?.trim()
        ) {
          orderValidationFailed([
            {
              field: 'gift',
              code: 'ORDER_VALIDATION_FAILED',
              message: 'بيانات مستلم الهدية غير مكتملة',
            },
          ]);
        }
        const zone = await this.deliveryReference.findActiveDeliveryZone(
          gift.recipient_delivery_zone_id!,
        );
        if (!zone) {
          orderValidationFailed([
            {
              field: 'gift.recipient_delivery_zone_id',
              code: 'ZONE_NOT_SERVED',
              message: 'منطقة التوصيل غير مدعومة',
            },
          ]);
        }
        feeAmount = roundMoneyHalfUp(Number(zone!.fee));
      } else {
        if (input.address_id == null) {
          orderValidationFailed([
            {
              field: 'address_id',
              code: 'ORDER_VALIDATION_FAILED',
              message: 'العنوان مطلوب',
            },
          ]);
        }
        const address = await this.addresses.findActiveForCustomer(
          customerId,
          input.address_id,
        );
        addressId = address.id;
        const zone = await this.deliveryReference.findActiveDeliveryZone(
          address.delivery_zone_id,
        );
        if (!zone) {
          orderValidationFailed([
            {
              field: 'address_id',
              code: 'ZONE_NOT_SERVED',
              message: 'منطقة التوصيل غير مدعومة',
            },
          ]);
        }
        feeAmount = roundMoneyHalfUp(Number(zone!.fee));
      }
    } else if (input.order_type === 'shipping') {
      if (!input.shipping) {
        orderValidationFailed([
          {
            field: 'shipping',
            code: 'ORDER_VALIDATION_FAILED',
            message: 'تفاصيل الشحن مطلوبة',
          },
        ]);
      }
      const country = await this.deliveryReference.findActiveShippingCountry(
        input.shipping.shipping_country_id,
      );
      if (!country) {
        orderValidationFailed([
          {
            field: 'shipping.shipping_country_id',
            code: 'COUNTRY_NOT_SUPPORTED',
            message: 'دولة الشحن غير مدعومة',
          },
        ]);
      }
      const shippingCity = await this.deliveryReference.findShippingCity(
        input.shipping.shipping_city_id,
      );
      if (!shippingCity || !shippingCity.isActive) {
        orderValidationFailed([
          {
            field: 'shipping.shipping_city_id',
            code: 'SHIPPING_CITY_NOT_FOUND',
            message: 'مدينة الشحن غير موجودة أو غير نشطة.',
          },
        ]);
      }
      if (shippingCity!.shippingCountryId !== country!.id) {
        orderValidationFailed([
          {
            field: 'shipping.shipping_city_id',
            code: 'CITY_COUNTRY_MISMATCH',
            message: 'مدينة الشحن لا تنتمي إلى بلد الشحن المحدد.',
          },
        ]);
      }
      resolvedRecipientCity = shippingCity!.name;
      feeAmount = roundMoneyHalfUp(Number(country!.fee));
    } else {
      if (!input.event) {
        orderValidationFailed([
          {
            field: 'event',
            code: 'ORDER_VALIDATION_FAILED',
            message: 'تفاصيل المناسبة مطلوبة',
          },
        ]);
      }
      const zone = await this.deliveryReference.findActiveDeliveryZone(
        input.event.delivery_zone_id,
      );
      if (!zone) {
        orderValidationFailed([
          {
            field: 'event.delivery_zone_id',
            code: 'ZONE_NOT_SERVED',
            message: 'منطقة التوصيل غير مدعومة',
          },
        ]);
      }
      feeAmount = roundMoneyHalfUp(Number(zone!.fee));
      const today = getDamascusCalendarDate(new Date());
      const minEventDate = addCalendarDays(today, maxLeadTimeDays);
      if (compareCalendarDates(input.event.event_date, minEventDate) < 0) {
        orderValidationFailed([
          {
            field: 'event.event_date',
            code: 'DATE_BEFORE_LEAD_TIME',
            message: 'تاريخ المناسبة مبكر جداً',
          },
        ]);
      }
    }

    let deliveryDate: string | null = null;
    let deliveryPeriodId: number | null = null;
    let deliveryPeriod: DeliveryPeriodSlice | null = null;
    let isScheduled = false;

    const hasDeliveryDate = input.delivery_date != null && input.delivery_date !== '';
    const hasDeliveryPeriod = input.delivery_period_id != null;
    if (hasDeliveryDate !== hasDeliveryPeriod) {
      orderValidationFailed([
        {
          field: hasDeliveryDate ? 'delivery_period_id' : 'delivery_date',
          code: 'SCHEDULING_INCOMPLETE',
          message: 'يجب تحديد تاريخ التوصيل وفترة التوصيل معاً أو تركهما فارغين',
        },
      ]);
    }

    if (input.order_type === 'regular') {
      if (schedulingRequired && !hasDeliveryDate && !hasDeliveryPeriod) {
        orderValidationFailed([
          {
            field: 'delivery_date',
            code: 'SCHEDULING_REQUIRED',
            message: 'يجب اختيار تاريخ التوصيل وفترة التوصيل لمنتجات تُحضَّر عند الطلب',
          },
        ]);
      }
      if (hasDeliveryDate && hasDeliveryPeriod) {
        if (snapshots.some((product) => !product.allow_scheduling)) {
          orderValidationFailed([
            {
              field: 'delivery_date',
              code: 'SCHEDULING_NOT_ALLOWED',
              message: 'الجدولة غير متاحة لأحد المنتجات',
            },
          ]);
        }
        const slotOk = await this.deliveryAvailability.isScheduledDeliverySlotAvailable(
          input.delivery_date!,
          input.delivery_period_id!,
          maxLeadTimeDays,
        );
        if (!slotOk) {
          orderValidationFailed([
            {
              field: 'delivery_date',
              code: 'SLOT_NOT_AVAILABLE',
              message: 'موعد التوصيل المحدد غير متاح',
            },
          ]);
        }
        isScheduled = true;
        deliveryDate = input.delivery_date!;
        deliveryPeriodId = input.delivery_period_id!;
        const period = await this.deliveryReference.findDeliveryPeriod(deliveryPeriodId);
        if (!period) {
          orderValidationFailed([
            {
              field: 'delivery_period_id',
              code: 'SLOT_NOT_AVAILABLE',
              message: 'فترة التوصيل غير موجودة',
            },
          ]);
        }
        deliveryPeriod = this.deliveryReference.deliveryPeriodToSlice(period!);
      } else {
        const availability = await this.deliveryAvailability.getAvailabilityForMaxLeadTime(
          maxLeadTimeDays,
          { product_ids: productIds.map(String) },
        );
        if (!availability.earliest) {
          orderValidationFailed([
            {
              field: 'delivery_date',
              code: 'SLOT_NOT_AVAILABLE',
              message: 'لا يوجد موعد توصيل متاح حالياً',
            },
          ]);
        }
        deliveryDate = availability.earliest.date;
        deliveryPeriod = availability.earliest.delivery_period;
        deliveryPeriodId = Number(deliveryPeriod.id);
        isScheduled = false;
      }
    }

    const previewItems = input.items.map((item) => {
      const product = byId.get(item.product_id)!;
      const unitPrice = roundMoneyHalfUp(product.price);
      const lineTotal = roundMoneyHalfUp(unitPrice * item.quantity);
      return {
        product_id: String(product.id),
        name: product.name,
        quantity: item.quantity,
        unit_price: unitPrice,
        line_total: lineTotal,
      };
    });
    const subtotal = roundMoneyHalfUp(
      previewItems.reduce((sum, line) => sum + line.line_total, 0),
    );
    const totalAmount = roundMoneyHalfUp(subtotal + feeAmount);

    const grandma = snapshots[0]!;
    const preview: OrderPreviewResponse = {
      order_type: input.order_type,
      grandma: { id: String(grandma.grandma_id), name: grandma.grandma_name },
      is_scheduled: isScheduled,
      scheduling_required: schedulingRequired,
      delivery_date: input.order_type === 'regular' ? deliveryDate : null,
      delivery_period: input.order_type === 'regular' ? deliveryPeriod : null,
      prepare_start_date: null,
      items: previewItems,
      subtotal,
      fee_amount: feeAmount,
      total_amount: totalAmount,
    };

    return {
      preview,
      stockLines,
      productIds,
      maxLeadTimeDays,
      addressId,
      deliveryDate: input.order_type === 'regular' ? deliveryDate : null,
      deliveryPeriodId: input.order_type === 'regular' ? deliveryPeriodId : null,
      feeAmount,
      isGift,
      customerNotes: input.customer_notes ?? null,
      shippingDetail:
        input.shipping && resolvedRecipientCity != null
          ? {
              shipping_country_id: input.shipping.shipping_country_id,
              shipping_city_id: input.shipping.shipping_city_id,
              recipient_city: resolvedRecipientCity,
              recipient_name: input.shipping.recipient_name,
              recipient_phone: input.shipping.recipient_phone,
              recipient_address: input.shipping.recipient_address,
              preferred_send_date: input.shipping.preferred_send_date,
              shipping_notes: input.shipping.shipping_notes,
            }
          : null,
      eventDetail: input.event
        ? {
            event_type: input.event.event_type,
            event_date: input.event.event_date,
            event_time: input.event.event_time,
            guests_count: input.event.guests_count,
            delivery_zone_id: input.event.delivery_zone_id,
            event_address: input.event.event_address,
            contact_phone: input.event.contact_phone,
            special_notes: input.event.special_notes ?? null,
          }
        : null,
      giftDetail:
        isGift && input.gift
          ? {
              recipient_name:
                input.order_type === 'shipping' ? null : (input.gift.recipient_name ?? null),
              recipient_phone:
                input.order_type === 'shipping' ? null : (input.gift.recipient_phone ?? null),
              recipient_delivery_zone_id:
                input.order_type === 'shipping'
                  ? null
                  : (input.gift.recipient_delivery_zone_id ?? null),
              recipient_address:
                input.order_type === 'shipping' ? null : (input.gift.recipient_address ?? null),
              wrapping_type: input.gift.wrapping_type,
              card_message: input.gift.card_message ?? null,
              sender_name: input.gift.sender_name ?? null,
              hide_sender: input.gift.hide_sender,
            }
          : null,
      snapshotsByProductId: byId,
    };
  }

  private assertOrderShape(input: CheckoutRequestDto, isGift: boolean): void {
    const reject: OrderValidationDetail[] = [];
    if (input.order_type === 'regular') {
      if (input.shipping) {
        reject.push({ field: 'shipping', code: 'ORDER_VALIDATION_FAILED', message: 'حقول الشحن غير مقبولة في الطلب العادي' });
      }
      if (input.event) {
        reject.push({ field: 'event', code: 'ORDER_VALIDATION_FAILED', message: 'حقول المناسبة غير مقبولة في الطلب العادي' });
      }
    } else if (input.order_type === 'shipping') {
      if (!input.shipping) {
        reject.push({ field: 'shipping', code: 'ORDER_VALIDATION_FAILED', message: 'تفاصيل الشحن مطلوبة' });
      }
      if (input.address_id != null || input.delivery_date || input.delivery_period_id != null) {
        reject.push({ field: 'address_id', code: 'ORDER_VALIDATION_FAILED', message: 'حقول التوصيل المحلي غير مقبولة لطلب الشحن' });
      }
      if (input.gift) {
        this.rejectShippingGiftLocalRecipientFields(input.gift, reject);
      }
    } else {
      if (!input.event) {
        reject.push({ field: 'event', code: 'ORDER_VALIDATION_FAILED', message: 'تفاصيل المناسبة مطلوبة' });
      }
      if (input.address_id != null || input.delivery_date || input.delivery_period_id != null) {
        reject.push({ field: 'address_id', code: 'ORDER_VALIDATION_FAILED', message: 'حقول التوصيل المحلي غير مقبولة لطلب المناسبة' });
      }
      if (isGift || input.gift) {
        reject.push({ field: 'is_gift', code: 'GIFT_NOT_ALLOWED', message: 'الهدية غير متاحة لطلب المناسبة' });
      }
    }
    if (isGift && !input.gift) {
      reject.push({ field: 'gift', code: 'ORDER_VALIDATION_FAILED', message: 'تفاصيل الهدية مطلوبة' });
    }
    if (reject.length) {
      orderValidationFailed(reject);
    }
  }

  private rejectShippingGiftLocalRecipientFields(
    gift: NonNullable<CheckoutRequestDto['gift']>,
    reject: OrderValidationDetail[],
  ): void {
    const message = 'حقول مستلم الهدية المحلية غير مقبولة لطلب الشحن';
    if (gift.recipient_name != null && gift.recipient_name !== '') {
      reject.push({ field: 'gift.recipient_name', code: 'ORDER_VALIDATION_FAILED', message });
    }
    if (gift.recipient_phone != null && gift.recipient_phone !== '') {
      reject.push({ field: 'gift.recipient_phone', code: 'ORDER_VALIDATION_FAILED', message });
    }
    if (gift.recipient_delivery_zone_id != null) {
      reject.push({
        field: 'gift.recipient_delivery_zone_id',
        code: 'ORDER_VALIDATION_FAILED',
        message,
      });
    }
    if (gift.recipient_address != null && gift.recipient_address !== '') {
      reject.push({ field: 'gift.recipient_address', code: 'ORDER_VALIDATION_FAILED', message });
    }
  }

  private aggregateItems(
    items: CheckoutRequestDto['items'],
  ): Map<number, number> {
    const totals = new Map<number, number>();
    for (const item of items) {
      totals.set(item.product_id, (totals.get(item.product_id) ?? 0) + item.quantity);
    }
    return totals;
  }

  private channelAllowed(
    orderType: OrderType,
    product: CheckoutProductSnapshot,
  ): boolean {
    if (orderType === 'regular') {
      return product.channel_regular;
    }
    if (orderType === 'shipping') {
      return product.channel_shipping && product.category_allows_shipping;
    }
    return product.channel_event;
  }
}