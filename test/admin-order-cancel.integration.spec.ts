import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, type EntityManager } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { ProductsService } from '../project/src/modules/catalog/products.service.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { DeliveryPeriod } from '../project/src/modules/delivery/entities/delivery-period.entity.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { ShippingCity } from '../project/src/modules/delivery/entities/shipping-city.entity.js';
import { ShippingCountry } from '../project/src/modules/delivery/entities/shipping-country.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { ActivityLogService } from '../project/src/modules/identity/activity-log.service.js';
import { ActivityLog } from '../project/src/modules/identity/entities/activity-log.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import {
  Notification,
  NotificationType,
} from '../project/src/modules/identity/entities/notification.entity.js';
import {
  User,
  UserRole,
  UserStatus,
} from '../project/src/modules/identity/entities/user.entity.js';
import { NotificationWriter } from '../project/src/modules/identity/notification-writer.service.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { PaymentMethodType } from '../project/src/modules/payments/enums/payment-method-type.enum.js';
import { PaymentTransaction } from '../project/src/modules/payments/entities/payment-transaction.entity.js';
import { Refund } from '../project/src/modules/payments/entities/refund.entity.js';
import { OrderRefundService } from '../project/src/modules/payments/order-refund.service.js';
import { AdminOrdersService } from '../project/src/modules/orders/admin-orders.service.js';
import { OrderEventDetail } from '../project/src/modules/orders/entities/order-event-detail.entity.js';
import { OrderGiftDetail } from '../project/src/modules/orders/entities/order-gift-detail.entity.js';
import { OrderItem } from '../project/src/modules/orders/entities/order-item.entity.js';
import { OrderShippingDetail } from '../project/src/modules/orders/entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import type { OrderStatus, OrderType } from '../project/src/modules/orders/entities/order-enums.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { SubscriptionDelivery } from '../project/src/modules/subscriptions/entities/subscription-delivery.entity.js';
import { Subscription } from '../project/src/modules/subscriptions/entities/subscription.entity.js';
import { uniqueTestPhone } from './helpers/unique-phone.js';

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error(
    'Admin order cancel integration tests require a configured _test database',
  );
}

const describeDatabase = configured ? describe : describe.skip;

class ActivityLogThenFail extends ActivityLogService {
  override async record(
    manager: EntityManager,
    actorId: number,
    action: string,
    entityType: string,
    entityId: number,
  ): Promise<void> {
    await super.record(manager, actorId, action, entityType, entityId);
    throw new Error('activity write failed');
  }
}

class NotificationThenFail extends NotificationWriter {
  override async orderCancelledByAdmin(
    manager: EntityManager,
    customerId: number,
    orderId: number,
    reason: string,
  ): Promise<void> {
    await super.orderCancelledByAdmin(manager, customerId, orderId, reason);
    throw new Error('notification write failed');
  }
}

function catalogProducts(source: DataSource): ProductsService {
  return new ProductsService(
    source.getRepository(Product),
    source,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
  );
}

describeDatabase('Admin order cancellation against PostgreSQL', () => {
  let db: DataSource;
  let adminOrders: AdminOrdersService;
  let notificationFail: AdminOrdersService;
  let activityFail: AdminOrdersService;
  const suffix = randomUUID();
  let grandma: Grandma;
  let category: Category;
  let product: Product;
  let customer: User;
  let admin: User;
  let cash: PaymentMethod;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        User,
        Address,
        ActivityLog,
        Notification,
        City,
        DeliveryZone,
        DeliveryPeriod,
        ShippingCountry,
        ShippingCity,
        PaymentMethod,
        Category,
        Season,
        Grandma,
        VoiceMessage,
        Product,
        Box,
        SubscriptionPlan,
        Subscription,
        SubscriptionDelivery,
        Order,
        OrderItem,
        OrderShippingDetail,
        OrderEventDetail,
        OrderGiftDetail,
        OrderStatusHistory,
        PaymentTransaction,
        Refund,
      ],
    });
    await db.initialize();
    const products = catalogProducts(db);
    const notifications = new NotificationWriter();
    const refunds = new OrderRefundService();
    adminOrders = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogService(),
      notifications,
      products,
      refunds,
    );
    notificationFail = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogService(),
      new NotificationThenFail(),
      products,
      refunds,
    );
    activityFail = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogThenFail(),
      notifications,
      products,
      refunds,
    );

    const person = {
      first_name: 'اختبار',
      last_name: 'إلغاء',
      password_hash: `argon2id-admin-order-cancel-${suffix}`,
      status: UserStatus.ACTIVE,
    };
    customer = await db.getRepository(User).save({
      ...person,
      role: UserRole.CUSTOMER,
      phone: uniqueTestPhone(),
    });
    admin = await db.getRepository(User).save({
      ...person,
      role: UserRole.ADMIN,
      phone: uniqueTestPhone(),
    });
    grandma = await db.getRepository(Grandma).save({
      name: `admin-order-cancel-${suffix}`,
      status: 'active',
    });
    category = await db.getRepository(Category).save({
      name: `admin-order-cancel-${suffix}`,
      status: 'active',
      allows_shipping: false,
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `admin-order-cancel-${suffix}`,
      price: '10.00',
      sale_unit: 'كيلو',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '4',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });
    cash = await db.getRepository(PaymentMethod).save({
      name: `cash-cancel-${suffix}`,
      type: PaymentMethodType.CashOnDelivery,
      isActive: true,
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    try {
      if (grandma?.id) {
        const orders = `(SELECT id FROM orders WHERE grandma_id = $1)`;
        await db.query(
          `DELETE FROM notifications WHERE user_id = $2 OR order_id IN ${orders}`,
          [grandma.id, customer?.id ?? 0],
        );
        await db.query(
          `DELETE FROM activity_logs WHERE user_id = $2 OR (entity_type = 'order' AND entity_id IN ${orders})`,
          [grandma.id, admin?.id ?? 0],
        );
        await db.query(
          `DELETE FROM refunds WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(
          `DELETE FROM order_status_histories WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(`DELETE FROM order_items WHERE order_id IN ${orders}`, [
          grandma.id,
        ]);
        await db.query(`DELETE FROM orders WHERE grandma_id = $1`, [grandma.id]);
        if (product?.id) await db.getRepository(Product).delete(product.id);
        await db.getRepository(Grandma).delete(grandma.id);
      }
      if (category?.id) await db.getRepository(Category).delete(category.id);
      if (cash?.id) await db.getRepository(PaymentMethod).delete(cash.id);
      const userIds = [customer, admin].flatMap((user) => user?.id ?? []);
      if (userIds.length) {
        await db.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [userIds]);
      }
    } finally {
      await db.destroy();
    }
  });

  function saveOrder(values: Partial<Order> = {}) {
    return db.getRepository(Order).save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular' as OrderType,
      is_scheduled: false,
      is_gift: false,
      status: 'pending' as OrderStatus,
      payment_status: 'unpaid' as const,
      payment_method_id: cash.id,
      subtotal: '10.00',
      fee_amount: '0.00',
      total_amount: '10.00',
      inventory_held: false,
      ...values,
    });
  }

  async function addItem(orderId: number, quantity = '2') {
    await db.getRepository(OrderItem).save({
      order_id: orderId,
      product_id: product.id,
      product_name: product.name,
      quantity,
      unit_price: '10.00',
    });
  }

  async function setStock(stock: string) {
    await db.getRepository(Product).update({ id: product.id }, { stock });
  }

  async function stockValue() {
    const row = await db.getRepository(Product).findOneByOrFail({ id: product.id });
    return Number(row.stock);
  }

  async function refundCount(orderId: number) {
    return db.getRepository(Refund).count({ where: { order_id: orderId } });
  }

  it('cancels a pending order, restores held stock, and leaves payment unpaid', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true, payment_status: 'unpaid' });
    await addItem(order.id, '2');
    const reason = 'الكمية {reason}';

    const updated = await adminOrders.cancel(order.id, admin.id, { reason });

    expect(updated.status).toBe('cancelled');
    expect(updated.payment_status).toBe('unpaid');
    expect(updated.cancel_reason).toBe(reason);
    expect(updated.refunds).toEqual([]);
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('cancelled');
    expect(stored.payment_status).toBe('unpaid');
    expect(stored.inventory_held).toBe(false);
    expect(stored.cancel_reason).toBe(reason);
    expect(await stockValue()).toBe(6);
    expect(await refundCount(order.id)).toBe(0);
    const histories = await db.getRepository(OrderStatusHistory).find({
      where: { order_id: order.id },
    });
    expect(histories).toHaveLength(1);
    expect(histories[0]).toMatchObject({
      status: 'cancelled',
      changed_by: admin.id,
      note: null,
    });
    const messages = await db.getRepository(Notification).find({
      where: { order_id: order.id },
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      user_id: customer.id,
      type: NotificationType.ORDER_STATUS_CHANGED,
      message: `تم إلغاء طلبك من قبل الإدارة. سبب الإلغاء: ${reason}`,
    });
    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_type: 'order', entity_id: order.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      user_id: admin.id,
      action: 'order.cancel',
      entity_type: 'order',
      entity_id: order.id,
    });
  });

  it('cancels a confirmed paid order without restoring stock or changing payment status', async () => {
    await setStock('4');
    const order = await saveOrder({
      status: 'confirmed',
      payment_status: 'paid',
      inventory_held: false,
    });
    await addItem(order.id, '2');

    const updated = await adminOrders.cancel(order.id, admin.id, {
      reason: 'طلب العميل',
    });

    expect(updated.status).toBe('cancelled');
    expect(updated.payment_status).toBe('paid');
    expect(updated.cancel_reason).toBe('طلب العميل');
    expect(updated.refunds).toEqual([]);
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.inventory_held).toBe(false);
    expect(stored.payment_status).toBe('paid');
    expect(await stockValue()).toBe(4);
    expect(await refundCount(order.id)).toBe(0);
    const messages = await db.getRepository(Notification).find({
      where: { order_id: order.id },
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]?.type).toBe(NotificationType.ORDER_STATUS_CHANGED);
    expect(
      await db.getRepository(ActivityLog).count({
        where: { entity_type: 'order', entity_id: order.id, action: 'order.cancel' },
      }),
    ).toBe(1);
  });

  it('returns 404 when cancelling a missing order', async () => {
    await expect(
      adminOrders.cancel(2147483646, admin.id, { reason: 'سبب' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each(['preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'] as const)(
    'rejects cancellation of a %s order with 409 and does not restore stock',
    async (status) => {
      await setStock('4');
      const order = await saveOrder({
        status,
        payment_status: 'paid',
        inventory_held: true,
        cancel_reason: status === 'cancelled' ? 'سابق' : null,
      });
      await addItem(order.id, '2');

      try {
        await adminOrders.cancel(order.id, admin.id, { reason: 'سبب جديد' });
        throw new Error('expected a conflict');
      } catch (error) {
        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن إلغاء الطلب في هذه الحالة',
        });
      }
      const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
      expect(stored.status).toBe(status);
      expect(stored.payment_status).toBe('paid');
      expect(stored.inventory_held).toBe(true);
      expect(stored.cancel_reason).toBe(status === 'cancelled' ? 'سابق' : null);
      expect(await stockValue()).toBe(4);
      expect(await refundCount(order.id)).toBe(0);
      expect(
        await db.getRepository(OrderStatusHistory).count({ where: { order_id: order.id } }),
      ).toBe(0);
      expect(
        await db.getRepository(Notification).count({ where: { order_id: order.id } }),
      ).toBe(0);
      expect(
        await db.getRepository(ActivityLog).count({
          where: { entity_type: 'order', entity_id: order.id },
        }),
      ).toBe(0);
    },
  );

  it.each(['pending', 'confirmed'] as const)(
    'rejects cancellation of a refunded %s order with 409',
    async (status) => {
      await setStock('4');
      const order = await saveOrder({
        status,
        payment_status: 'refunded',
        inventory_held: true,
      });
      await addItem(order.id, '2');

      try {
        await adminOrders.cancel(order.id, admin.id, { reason: 'سبب' });
        throw new Error('expected a conflict');
      } catch (error) {
        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن إلغاء الطلب في هذه الحالة',
        });
      }
      const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
      expect(stored.status).toBe(status);
      expect(stored.payment_status).toBe('refunded');
      expect(stored.inventory_held).toBe(true);
      expect(await stockValue()).toBe(4);
      expect(await refundCount(order.id)).toBe(0);
    },
  );

  it('rolls back cancellation and restored stock when the notification insert fails', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true, payment_status: 'paid' });
    await addItem(order.id, '2');

    await expect(
      notificationFail.cancel(order.id, admin.id, { reason: 'سبب' }),
    ).rejects.toThrow('notification write failed');

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('pending');
    expect(stored.payment_status).toBe('paid');
    expect(stored.inventory_held).toBe(true);
    expect(stored.cancel_reason).toBeNull();
    expect(await stockValue()).toBe(4);
    expect(await refundCount(order.id)).toBe(0);
    expect(
      await db.getRepository(OrderStatusHistory).count({ where: { order_id: order.id } }),
    ).toBe(0);
    expect(
      await db.getRepository(Notification).count({ where: { order_id: order.id } }),
    ).toBe(0);
    expect(
      await db.getRepository(ActivityLog).count({
        where: { entity_type: 'order', entity_id: order.id },
      }),
    ).toBe(0);
  });

  it('rolls back cancellation and restored stock when the activity insert fails', async () => {
    await setStock('4');
    const order = await saveOrder({
      status: 'confirmed',
      payment_status: 'paid',
      inventory_held: true,
    });
    await addItem(order.id, '2');

    await expect(
      activityFail.cancel(order.id, admin.id, { reason: 'سبب' }),
    ).rejects.toThrow('activity write failed');

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('confirmed');
    expect(stored.payment_status).toBe('paid');
    expect(stored.inventory_held).toBe(true);
    expect(stored.cancel_reason).toBeNull();
    expect(await stockValue()).toBe(4);
    expect(await refundCount(order.id)).toBe(0);
    expect(
      await db.getRepository(Notification).count({ where: { order_id: order.id } }),
    ).toBe(0);
    expect(
      await db.getRepository(ActivityLog).count({
        where: { entity_type: 'order', entity_id: order.id },
      }),
    ).toBe(0);
  });
});
