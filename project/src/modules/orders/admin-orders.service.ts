import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { ProductsService } from '../catalog/products.service.js';
import { DeliveryPeriod } from '../delivery/entities/delivery-period.entity.js';
import { ActivityLogService } from '../identity/activity-log.service.js';
import { Address } from '../identity/entities/address.entity.js';
import { User } from '../identity/entities/user.entity.js';
import { NotificationWriter } from '../identity/notification-writer.service.js';
import { PaymentMethod } from '../payments/entities/payment-method.entity.js';
import { PaymentMethodType } from '../payments/enums/payment-method-type.enum.js';
import { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import { Refund } from '../payments/entities/refund.entity.js';
import { OrderRefundService } from '../payments/order-refund.service.js';
import {
  mapAdminOrder,
  mapAdminOrderSummary,
  toRefundResponse,
} from './admin-order-response.mapper.js';
import {
  type AdminOrderUpdateDto,
  assertAdminOrderUpdate,
} from './dto/admin-order-update.dto.js';
import type { OrderStatusUpdateRequestDto } from './dto/order-status-update-request.dto.js';
import type { RefundInputDto } from './dto/refund-input.dto.js';
import type { RequiredReasonRequestDto } from './dto/required-reason-request.dto.js';
import type { ShipmentInputDto } from './dto/shipment-input.dto.js';
import type {
  AdminListOrdersQuery,
  AdminOrderSort,
} from './dto/admin-list-orders.query.js';
import { OrderEventDetail } from './entities/order-event-detail.entity.js';
import { OrderGiftDetail } from './entities/order-gift-detail.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderShippingDetail } from './entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';
import { Order } from './entities/order.entity.js';
import type { OrderStatus } from './entities/order-enums.js';

const FULFILLMENT_NEXT: Partial<
  Record<OrderStatus, OrderStatusUpdateRequestDto['status']>
> = {
  confirmed: 'preparing',
  preparing: 'ready',
  ready: 'out_for_delivery',
  out_for_delivery: 'delivered',
};

function hasRecordedShipment(detail: OrderShippingDetail | null): boolean {
  const tracking = detail?.tracking_number;
  return (
    typeof tracking === 'string' && tracking.length >= 1 && tracking.length <= 100
  );
}

const ORDER_SORTS: Record<
  AdminOrderSort,
  { column: string; direction: 'ASC' | 'DESC' }
> = {
  created_at_desc: { column: 'ord.created_at', direction: 'DESC' },
  created_at_asc: { column: 'ord.created_at', direction: 'ASC' },
  delivery_date: { column: 'ord.delivery_date', direction: 'ASC' },
  prepare_start_date: { column: 'ord.prepare_start_date', direction: 'ASC' },
};

const CUSTOMER_COLUMNS = [
  'customer.id',
  'customer.role',
  'customer.first_name',
  'customer.last_name',
  'customer.phone',
  'customer.status',
  'customer.created_at',
  'customer.updated_at',
];

function resolveSort(sort: string | undefined) {
  if (sort && Object.hasOwn(ORDER_SORTS, sort)) {
    return ORDER_SORTS[sort as AdminOrderSort];
  }
  return ORDER_SORTS.created_at_desc;
}

function utcDateStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function utcDateEndExclusive(isoDate: string): Date {
  return new Date(utcDateStart(isoDate).getTime() + 86_400_000);
}

function notFound(): NotFoundException {
  return new NotFoundException({
    code: 'NOT_FOUND',
    message: 'العنصر غير موجود',
  });
}

function conflict(message: string): ConflictException {
  return new ConflictException({ code: 'CONFLICT', message });
}

function invalidTransition(message: string): ConflictException {
  return new ConflictException({
    code: 'INVALID_STATE_TRANSITION',
    message,
  });
}

@Injectable()
export class AdminOrdersService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly dataSource: DataSource,
    private readonly activity: ActivityLogService,
    private readonly notifications: NotificationWriter,
    private readonly products: ProductsService,
    private readonly orderRefunds: OrderRefundService,
  ) {}

  async list(query: AdminListOrdersQuery) {
    const rowsQuery = this.orders
      .createQueryBuilder('ord')
      .innerJoin('ord.customer', 'customer')
      .addSelect(CUSTOMER_COLUMNS)
      .innerJoin('ord.grandma', 'grandma')
      .addSelect(['grandma.id', 'grandma.name']);
    this.applyFilters(rowsQuery, query);
    const sort = resolveSort(query.sort);
    rowsQuery.orderBy(sort.column, sort.direction).addOrderBy('ord.id', 'DESC');

    const offset = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(offset)) {
      return pageResult(
        [],
        query.page,
        query.limit,
        await rowsQuery.getCount(),
      );
    }

    const [rows, total] = await rowsQuery
      .skip(offset)
      .take(query.limit)
      .getManyAndCount();
    const totalPages = Math.ceil(total / query.limit);
    const visible = query.page > totalPages ? [] : rows;
    return pageResult(
      visible.map((row) => mapAdminOrderSummary(row)),
      query.page,
      query.limit,
      total,
    );
  }

  async getById(orderId: number) {
    const order = await this.orders.findOne({
      where: { id: orderId },
      relations: { grandma: true },
    });
    if (!order) throw notFound();

    const [
      customer,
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
      this.dataSource.getRepository(User).findOne({
        where: { id: order.customer_id },
        select: {
          id: true,
          role: true,
          first_name: true,
          last_name: true,
          phone: true,
          status: true,
          created_at: true,
          updated_at: true,
        },
      }),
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
            relations: { delivery_zone: true },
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
    if (!customer) throw notFound();

    order.customer = customer;
    return mapAdminOrder({
      order,
      items,
      timeline,
      paymentMethod,
      address,
      deliveryPeriod,
      gift,
      shipping,
      event,
      transactions,
      refunds,
    });
  }

  async update(orderId: number, actorId: number, input: AdminOrderUpdateDto) {
    assertAdminOrderUpdate(input);
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw notFound();

      const noteProvided = input.delivery_responsible_note !== undefined;
      const markPaid = input.payment_status === 'paid';
      if (markPaid) await this.assertCashPayable(manager, order);

      if (noteProvided) {
        order.delivery_responsible_note = input.delivery_responsible_note ?? null;
      }
      const becameConfirmed = markPaid && order.status === 'pending';
      if (markPaid) {
        order.payment_status = 'paid';
        if (becameConfirmed) order.status = 'confirmed';
      }
      await orders.save(order);

      if (becameConfirmed) {
        const history = manager.getRepository(OrderStatusHistory);
        await history.save(
          history.create({
            order_id: order.id,
            status: 'confirmed',
            changed_by: actorId,
            note: null,
          }),
        );
        await this.notifications.orderConfirmed(
          manager,
          order.customer_id,
          order.id,
        );
      }
      if (noteProvided) {
        await this.activity.record(
          manager,
          actorId,
          'order.delivery_note.update',
          'order',
          order.id,
        );
      }
      if (markPaid) {
        await this.activity.record(
          manager,
          actorId,
          'order.payment.mark_paid',
          'order',
          order.id,
        );
      }
    });
    return this.getById(orderId);
  }

  async approve(orderId: number, actorId: number) {
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw notFound();
      await this.assertApprovable(manager, order);

      order.status = 'confirmed';
      await orders.save(order);

      const history = manager.getRepository(OrderStatusHistory);
      await history.save(
        history.create({
          order_id: order.id,
          status: 'confirmed',
          changed_by: actorId,
          note: null,
        }),
      );
      await this.notifications.orderApproved(
        manager,
        order.customer_id,
        order.id,
      );
      await this.activity.record(
        manager,
        actorId,
        'order.approve',
        'order',
        order.id,
      );
    });
    return this.getById(orderId);
  }

  async reject(
    orderId: number,
    actorId: number,
    input: RequiredReasonRequestDto,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw notFound();
      if (order.status !== 'pending') {
        throw invalidTransition('لا يمكن رفض الطلب في هذه الحالة');
      }

      if (order.inventory_held) {
        const items = await manager.getRepository(OrderItem).find({
          where: { order_id: orderId },
          order: { id: 'ASC' },
        });
        await this.products.restoreStockForOrder(
          manager,
          items.map((item) => ({
            productId: item.product_id,
            quantity: Number(item.quantity),
          })),
        );
        order.inventory_held = false;
      }

      order.status = 'cancelled';
      order.cancel_reason = input.reason;
      await orders.save(order);

      const history = manager.getRepository(OrderStatusHistory);
      await history.save(
        history.create({
          order_id: order.id,
          status: 'cancelled',
          changed_by: actorId,
          note: null,
        }),
      );
      await this.notifications.orderRejected(
        manager,
        order.customer_id,
        order.id,
        input.reason,
      );
      await this.activity.record(
        manager,
        actorId,
        'order.reject',
        'order',
        order.id,
      );
    });
    return this.getById(orderId);
  }

  async cancel(
    orderId: number,
    actorId: number,
    input: RequiredReasonRequestDto,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw notFound();
      if (order.status !== 'pending' && order.status !== 'confirmed') {
        throw invalidTransition('لا يمكن إلغاء الطلب في هذه الحالة');
      }
      if (order.payment_status === 'refunded') {
        throw invalidTransition('لا يمكن إلغاء الطلب في هذه الحالة');
      }

      if (order.inventory_held) {
        const items = await manager.getRepository(OrderItem).find({
          where: { order_id: orderId },
          order: { id: 'ASC' },
        });
        await this.products.restoreStockForOrder(
          manager,
          items.map((item) => ({
            productId: item.product_id,
            quantity: Number(item.quantity),
          })),
        );
        order.inventory_held = false;
      }

      order.status = 'cancelled';
      order.cancel_reason = input.reason;
      await orders.save(order);

      const history = manager.getRepository(OrderStatusHistory);
      await history.save(
        history.create({
          order_id: order.id,
          status: 'cancelled',
          changed_by: actorId,
          note: null,
        }),
      );
      await this.notifications.orderCancelledByAdmin(
        manager,
        order.customer_id,
        order.id,
        input.reason,
      );
      await this.activity.record(
        manager,
        actorId,
        'order.cancel',
        'order',
        order.id,
      );
    });
    return this.getById(orderId);
  }

  async updateStatus(
    orderId: number,
    actorId: number,
    input: OrderStatusUpdateRequestDto,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw notFound();
      if (FULFILLMENT_NEXT[order.status] !== input.status) {
        throw invalidTransition('لا يمكن تغيير حالة الطلب في هذه الحالة');
      }
      if (order.payment_status === 'refunded') {
        throw invalidTransition('لا يمكن تغيير حالة طلب تم استرداد مبلغه');
      }
      if (input.status === 'out_for_delivery' && order.order_type === 'shipping') {
        const shipping = await manager
          .getRepository(OrderShippingDetail)
          .findOne({ where: { order_id: order.id } });
        if (!hasRecordedShipment(shipping)) {
          throw invalidTransition('لا يمكن إخراج الطلب للتوصيل قبل تسجيل رقم التتبع');
        }
      }

      order.status = input.status;
      await orders.save(order);

      const history = manager.getRepository(OrderStatusHistory);
      await history.save(
        history.create({
          order_id: order.id,
          status: input.status,
          changed_by: actorId,
          note: input.note === undefined ? null : input.note,
        }),
      );
      await this.notifications.orderFulfillmentChanged(
        manager,
        order.customer_id,
        order.id,
        input.status,
      );
      await this.activity.record(
        manager,
        actorId,
        'order.status.update',
        'order',
        order.id,
      );
    });
    return this.getById(orderId);
  }

  async setShipment(orderId: number, actorId: number, input: ShipmentInputDto) {
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw notFound();
      if (order.order_type !== 'shipping') {
        throw invalidTransition(
          'لا يمكن تسجيل بيانات الشحنة لهذا النوع من الطلبات.',
        );
      }

      const details = manager.getRepository(OrderShippingDetail);
      const shipping = await details.findOne({
        where: { order_id: order.id },
      });
      if (!shipping) throw notFound();

      shipping.tracking_number = input.tracking_number;
      if (input.shipping_company_name !== undefined) {
        shipping.shipping_company_name = input.shipping_company_name;
      }
      await details.save(shipping);

      await this.activity.record(
        manager,
        actorId,
        'order.shipment.update',
        'order',
        order.id,
      );
    });
    return this.getById(orderId);
  }

  async recordRefund(orderId: number, actorId: number, input: RefundInputDto) {
    const reason = input.reason.trim();
    if (!reason) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_ERROR',
        message: 'سبب الاسترداد مطلوب',
      });
    }
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.getRepository(Order).findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw notFound();
      const refund = await this.orderRefunds.record(
        manager,
        order,
        actorId,
        input.amount.toFixed(2),
        reason,
      );
      await this.activity.record(
        manager,
        actorId,
        'refund.create',
        'refund',
        refund.id,
      );
      return toRefundResponse(refund);
    });
  }

  private async assertApprovable(manager: EntityManager, order: Order): Promise<void> {
    if (
      order.order_type !== 'regular' ||
      order.status !== 'pending' ||
      order.payment_status !== 'unpaid' ||
      order.payment_method_id == null
    ) {
      throw invalidTransition('لا يمكن قبول الطلب في هذه الحالة');
    }
    const method = await manager.getRepository(PaymentMethod).findOne({
      where: { id: order.payment_method_id },
    });
    if (method?.type !== PaymentMethodType.CashOnDelivery) {
      throw invalidTransition('لا يمكن قبول الطلب في هذه الحالة');
    }
  }

  private async assertCashPayable(manager: EntityManager, order: Order): Promise<void> {
    if (order.payment_status === 'paid') {
      throw conflict('تم دفع هذا الطلب مسبقاً');
    }
    if (
      order.payment_status !== 'unpaid' ||
      (order.status !== 'pending' && order.status !== 'confirmed')
    ) {
      throw conflict('لا يمكن تعليم دفع هذا الطلب في حالته الحالية');
    }
    if (order.payment_method_id == null) {
      throw conflict('لا يمكن تعليم طلب غير نقدي كمدفوع');
    }
    const method = await manager.getRepository(PaymentMethod).findOne({
      where: { id: order.payment_method_id },
    });
    if (method?.type !== PaymentMethodType.CashOnDelivery) {
      throw conflict('لا يمكن تعليم طلب غير نقدي كمدفوع');
    }
  }

  private applyFilters(
    rowsQuery: ReturnType<Repository<Order>['createQueryBuilder']>,
    query: AdminListOrdersQuery,
  ) {
    if (query.status) {
      rowsQuery.andWhere('ord.status = :status', { status: query.status });
    }
    if (query.payment_status) {
      rowsQuery.andWhere('ord.payment_status = :paymentStatus', {
        paymentStatus: query.payment_status,
      });
    }
    if (query.order_type) {
      rowsQuery.andWhere('ord.order_type = :orderType', {
        orderType: query.order_type,
      });
    }
    if (query.grandma_id) {
      rowsQuery.andWhere('ord.grandma_id = :grandmaId', {
        grandmaId: query.grandma_id,
      });
    }
    if (query.customer_id) {
      rowsQuery.andWhere('ord.customer_id = :customerId', {
        customerId: query.customer_id,
      });
    }
    if (query.is_scheduled !== undefined) {
      rowsQuery.andWhere('ord.is_scheduled = :isScheduled', {
        isScheduled: query.is_scheduled,
      });
    }
    if (query.is_gift !== undefined) {
      rowsQuery.andWhere('ord.is_gift = :isGift', { isGift: query.is_gift });
    }
    if (query.date_from) {
      rowsQuery.andWhere('ord.created_at >= :dateFrom', {
        dateFrom: utcDateStart(query.date_from),
      });
    }
    if (query.date_to) {
      rowsQuery.andWhere('ord.created_at < :dateToExclusive', {
        dateToExclusive: utcDateEndExclusive(query.date_to),
      });
    }
  }
}
