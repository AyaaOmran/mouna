import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ProductsService } from '../catalog/products.service.js';
import { PaymentMethodsService } from '../payments/payment-methods.service.js';
import { PaymentMethodType } from '../payments/enums/payment-method-type.enum.js';
import { OrderCheckoutService } from './order-checkout.service.js';
import type { CheckoutRequestDto } from './dto/checkout-request.dto.js';
import type { CreateOrderRequestDto } from './dto/create-order-request.dto.js';
import { moneyEquals } from './checkout-money.js';
import { orderValidationFailed } from './order-validation.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';
import { OrderGiftDetail } from './entities/order-gift-detail.entity.js';
import { OrderShippingDetail } from './entities/order-shipping-detail.entity.js';
import { OrderEventDetail } from './entities/order-event-detail.entity.js';
import type { ListMyOrdersQuery } from './dto/list-my-orders.query.js';
import type { OptionalReasonRequestDto } from './dto/optional-reason-request.dto.js';
import {
  mapOrderToResponse,
  mapOrderToSummary,
} from './order-response.mapper.js';
import { orderListStatusWhere } from './order-status-group.js';
import type { OrderPreviewResponse } from './order-checkout.types.js';
import { DeliveryPeriod } from '../delivery/entities/delivery-period.entity.js';
import { Address } from '../identity/entities/address.entity.js';
import { PaymentMethod } from '../payments/entities/payment-method.entity.js';
import { ProductRatingsService } from '../reviews/product-ratings.service.js';
import { isReviewWindowOpen, reviewDeadline } from '../reviews/order-review-eligibility.js';
import { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import { Refund } from '../payments/entities/refund.entity.js';
import {
  toCustomerPaymentTransactionResponse,
  toCustomerRefundResponse,
} from './order-response.mapper.js';
import type { ResolvedCheckout } from './order-checkout.types.js';

function orderReservesReadyStock(
  resolved: Pick<ResolvedCheckout, 'stockLines' | 'snapshotsByProductId'>,
): boolean {
  return resolved.stockLines.some((line) => {
    const snapshot = resolved.snapshotsByProductId.get(line.productId);
    return snapshot?.fulfillment_type === 'ready';
  });
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly checkout: OrderCheckoutService,
    private readonly products: ProductsService,
    private readonly paymentMethods: PaymentMethodsService,
    private readonly dataSource: DataSource,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly ratings: ProductRatingsService,
  ) {}

  async preview(
    customerId: number,
    input: CheckoutRequestDto,
  ): Promise<OrderPreviewResponse> {
    const resolved = await this.checkout.resolveCheckout(customerId, input);
    return resolved.preview;
  }

  async listMyOrders(customerId: number, query: ListMyOrdersQuery) {
    const statusWhere = orderListStatusWhere(query.status_group);
    const [rows, total] = await this.orders.findAndCount({
      where: { customer_id: customerId, ...statusWhere },
      relations: { grandma: true },
      order: { created_at: 'DESC', id: 'DESC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    const totalPages = Math.ceil(total / query.limit);
    return {
      data:
        query.page > totalPages ? [] : rows.map((row) => mapOrderToSummary(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: totalPages,
      },
    };
  }

  async cancelMyOrder(
    customerId: number,
    orderId: number,
    input: OptionalReasonRequestDto = {},
  ) {
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId, customer_id: customerId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'العنصر غير موجود',
        });
      }
      if (order.status !== 'pending') {
        throw new ConflictException({
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن إلغاء الطلب في هذه الحالة',
        });
      }

      if (order.inventory_held) {
        const items = await manager.getRepository(OrderItem).find({
          where: { order_id: orderId },
          order: { id: 'ASC' },
        });
        const stockLines = items.map((item) => ({
          productId: item.product_id,
          quantity: Number(item.quantity),
        }));
        await this.products.restoreStockForOrder(manager, stockLines);
        order.inventory_held = false;
      }

      order.status = 'cancelled';
      order.cancel_reason = input.reason ?? null;
      await orders.save(order);

      const histories = manager.getRepository(OrderStatusHistory);
      await histories.save(
        histories.create({
          order_id: orderId,
          status: 'cancelled',
          changed_by: customerId,
          note: null,
        }),
      );
    });

    return this.getMyOrder(customerId, orderId);
  }

  async getMyOrder(customerId: number, orderId: number) {
    const order = await this.orders.findOne({
      where: { id: orderId, customer_id: customerId },
      relations: { grandma: true },
    });
    if (!order) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'العنصر غير موجود',
      });
    }
    return this.mapLoadedOrder(order);
  }

  async create(customerId: number, input: CreateOrderRequestDto) {
    const resolved = await this.checkout.resolveCheckout(customerId, input);
    const paymentMethod = await this.assertPaymentMethod(
      input.payment_method_id,
      input.order_type,
    );

    if (!moneyEquals(input.expected_total_amount, resolved.preview.total_amount)) {
      throw new ConflictException({
        code: 'PRICE_CHANGED',
        message: 'تغيّر السعر الإجمالي',
        preview: resolved.preview,
      });
    }

    const grandmaId = Number(resolved.preview.grandma.id);

    const orderId = await this.dataSource.transaction(async (manager) => {
      await this.products.reserveStockForOrder(manager, resolved.stockLines);

      const orders = manager.getRepository(Order);
      const order = await orders.save(
        orders.create({
          customer_id: customerId,
          grandma_id: grandmaId,
          order_type: input.order_type,
          is_scheduled: resolved.preview.is_scheduled,
          is_gift: resolved.isGift,
          status: 'pending',
          payment_status: 'unpaid',
          payment_method_id: paymentMethod.id,
          address_id: resolved.addressId,
          delivery_date: resolved.deliveryDate,
          delivery_period_id: resolved.deliveryPeriodId,
          prepare_start_date: null,
          subtotal: resolved.preview.subtotal.toFixed(2),
          fee_amount: resolved.preview.fee_amount.toFixed(2),
          total_amount: resolved.preview.total_amount.toFixed(2),
          customer_notes: resolved.customerNotes,
          delivery_responsible_note: null,
          cancel_reason: null,
          inventory_held: orderReservesReadyStock(resolved),
        }),
      );

      const items = manager.getRepository(OrderItem);
      for (const line of resolved.preview.items) {
        const productId = Number(line.product_id);
        await items.save(
          items.create({
            order_id: order.id,
            product_id: productId,
            product_name: line.name,
            quantity: String(line.quantity),
            unit_price: line.unit_price.toFixed(2),
          }),
        );
      }

      if (resolved.shippingDetail) {
        const shipping = manager.getRepository(OrderShippingDetail);
        await shipping.save(
          shipping.create({
            order_id: order.id,
            shipping_country_id: resolved.shippingDetail.shipping_country_id,
            shipping_city_id: resolved.shippingDetail.shipping_city_id,
            recipient_city: resolved.shippingDetail.recipient_city,
            recipient_name: resolved.shippingDetail.recipient_name,
            recipient_phone: resolved.shippingDetail.recipient_phone,
            recipient_address: resolved.shippingDetail.recipient_address,
            preferred_send_date: resolved.shippingDetail.preferred_send_date,
            shipping_notes: resolved.shippingDetail.shipping_notes ?? null,
            shipping_company_name: null,
            tracking_number: null,
          }),
        );
      }

      if (resolved.eventDetail) {
        const events = manager.getRepository(OrderEventDetail);
        await events.save(
          events.create({
            order_id: order.id,
            event_type: resolved.eventDetail.event_type,
            event_date: resolved.eventDetail.event_date,
            event_time: resolved.eventDetail.event_time,
            guests_count: resolved.eventDetail.guests_count,
            delivery_zone_id: resolved.eventDetail.delivery_zone_id,
            event_address: resolved.eventDetail.event_address,
            contact_phone: resolved.eventDetail.contact_phone,
            special_notes: resolved.eventDetail.special_notes,
          }),
        );
      }

      if (resolved.giftDetail) {
        const gifts = manager.getRepository(OrderGiftDetail);
        await gifts.save(
          gifts.create({
            order_id: order.id,
            ...resolved.giftDetail,
          }),
        );
      }

      const histories = manager.getRepository(OrderStatusHistory);
      await histories.save(
        histories.create({
          order_id: order.id,
          status: 'pending',
          changed_by: customerId,
          note: null,
        }),
      );

      return order.id;
    });

    return this.loadOrderResponse(orderId);
  }

  private async assertPaymentMethod(
    paymentMethodId: number,
    orderType: CreateOrderRequestDto['order_type'],
  ) {
    const method = await this.paymentMethods.findActiveById(paymentMethodId);
    if (!method) {
      orderValidationFailed([
        {
          field: 'payment_method_id',
          code: 'PAYMENT_METHOD_INACTIVE',
          message: 'طريقة الدفع غير متاحة',
        },
      ]);
    }
    if (
      (orderType === 'shipping' || orderType === 'event') &&
      method!.type !== PaymentMethodType.Electronic
    ) {
      orderValidationFailed([
        {
          field: 'payment_method_id',
          code: 'ELECTRONIC_PAYMENT_REQUIRED',
          message: 'هذا الطلب يتطلب دفعاً إلكترونياً',
        },
      ]);
    }
    return method!;
  }

  private async loadOrderResponse(orderId: number) {
    const order = await this.orders.findOne({
      where: { id: orderId },
      relations: { grandma: true },
    });
    if (!order) {
      throw new Error('Created order row missing after commit');
    }

    return {
      body: await this.mapLoadedOrder(order),
      location: `/api/v1/orders/${orderId}`,
    };
  }

  private async mapLoadedOrder(order: Order) {
    const orderId = order.id;
    const [
      items,
      timeline,
      gift,
      shipping,
      event,
      paymentMethod,
      deliveryPeriod,
      address,
      transactions,
      refunds,
    ] = await Promise.all([
      this.dataSource.getRepository(OrderItem).find({
        where: { order_id: orderId },
        order: { id: 'ASC' },
      }),
      this.dataSource.getRepository(OrderStatusHistory).find({
        where: { order_id: orderId },
        order: { changed_at: 'ASC', id: 'ASC' },
      }),
      this.dataSource.getRepository(OrderGiftDetail).findOne({
        where: { order_id: orderId },
        relations: { recipient_delivery_zone: true },
      }),
      this.dataSource.getRepository(OrderShippingDetail).findOne({
        where: { order_id: orderId },
        relations: { shipping_country: true },
      }),
      this.dataSource.getRepository(OrderEventDetail).findOne({
        where: { order_id: orderId },
        relations: { delivery_zone: true },
      }),
      order.payment_method_id
        ? this.dataSource.getRepository(PaymentMethod).findOne({
            where: { id: order.payment_method_id },
          })
        : Promise.resolve(null),
      order.delivery_period_id
        ? this.dataSource.getRepository(DeliveryPeriod).findOne({
            where: { id: order.delivery_period_id },
          })
        : Promise.resolve(null),
      order.address_id
        ? this.dataSource.getRepository(Address).findOne({
            where: { id: order.address_id },
          })
        : Promise.resolve(null),
      this.dataSource.getRepository(PaymentTransaction).find({
        where: { order_id: orderId },
        order: { created_at: 'ASC', id: 'ASC' },
      }),
      this.dataSource.getRepository(Refund).find({
        where: { order_id: orderId },
        order: { recorded_at: 'ASC', id: 'ASC' },
      }),
    ]);

    const reviews = await this.ratings.reviewsForOrderItems(items.map((item) => item.id));
    const firstDelivered = timeline.find((entry) => entry.status === 'delivered');
    const deadline = order.status === 'delivered' ? reviewDeadline(firstDelivered?.changed_at ?? null) : null;
    return mapOrderToResponse({
      order,
      items,
      timeline,
      paymentMethod,
      address,
      deliveryPeriod,
      gift,
      shipping,
      event,
      reviews,
      reviewDeadline: deadline,
      reviewWindowOpen: deadline !== null && isReviewWindowOpen(deadline, new Date()),
      payment_transactions: transactions.map(toCustomerPaymentTransactionResponse),
      refunds: refunds.map(toCustomerRefundResponse),
    });
  }
}
