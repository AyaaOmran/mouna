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
    'Admin order decision integration tests require a configured _test database',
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
  override async orderApproved(
    manager: EntityManager,
    customerId: number,
    orderId: number,
  ): Promise<void> {
    await super.orderApproved(manager, customerId, orderId);
    throw new Error('notification write failed');
  }

  override async orderRejected(
    manager: EntityManager,
    customerId: number,
    orderId: number,
    reason: string,
  ): Promise<void> {
    await super.orderRejected(manager, customerId, orderId, reason);
    throw new Error('notification write failed');
  }
}

class StockThenFail extends ProductsService {
  override async restoreStockForOrder(
    ...args: Parameters<ProductsService['restoreStockForOrder']>
  ): Promise<void> {
    await super.restoreStockForOrder(...args);
    throw new Error('stock restore failed');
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

describeDatabase('Admin order approval and rejection against PostgreSQL', () => {
  let db: DataSource;
  let adminOrders: AdminOrdersService;
  let notificationFail: AdminOrdersService;
  let activityFail: AdminOrdersService;
  let stockFail: AdminOrdersService;
  const suffix = randomUUID();
  let grandma: Grandma;
  let category: Category;
  let product: Product;
  let customer: User;
  let admin: User;
  let cash: PaymentMethod;
  let electronic: PaymentMethod;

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
    stockFail = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogService(),
      notifications,
      new StockThenFail(
        db.getRepository(Product),
        db,
        null as never,
        null as never,
        null as never,
        null as never,
        null as never,
      ),
      refunds,
    );

    const person = {
      first_name: 'اختبار',
      last_name: 'قرار',
      password_hash: `argon2id-admin-order-decision-${suffix}`,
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
      name: `admin-order-decision-${suffix}`,
      status: 'active',
    });
    category = await db.getRepository(Category).save({
      name: `admin-order-decision-${suffix}`,
      status: 'active',
      allows_shipping: false,
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `admin-order-decision-${suffix}`,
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
      name: `cash-decision-${suffix}`,
      type: PaymentMethodType.CashOnDelivery,
      isActive: true,
    });
    electronic = await db.getRepository(PaymentMethod).save({
      name: `electronic-decision-${suffix}`,
      type: PaymentMethodType.Electronic,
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
      if (electronic?.id) {
        await db.getRepository(PaymentMethod).delete(electronic.id);
      }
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

  async function counts(orderId: number) {
    const [history, notifications, activity] = await Promise.all([
      db.getRepository(OrderStatusHistory).count({ where: { order_id: orderId } }),
      db.getRepository(Notification).count({ where: { order_id: orderId } }),
      db.getRepository(ActivityLog).count({
        where: { entity_type: 'order', entity_id: orderId },
      }),
    ]);
    return { history, notifications, activity };
  }

  it('approves a pending unpaid cash order without collecting payment or releasing stock', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true });
    await addItem(order.id, '2');

    const updated = await adminOrders.approve(order.id, admin.id);

    expect(updated.status).toBe('confirmed');
    expect(updated.payment_status).toBe('unpaid');
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.inventory_held).toBe(true);
    expect(await stockValue()).toBe(4);
    const timeline = updated.timeline as {
      status: string;
      changed_by: string | null;
      note: string | null;
    }[];
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      status: 'confirmed',
      changed_by: String(admin.id),
      note: null,
    });
    const messages = await db.getRepository(Notification).find({
      where: { order_id: order.id },
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      user_id: customer.id,
      type: NotificationType.ORDER_STATUS_CHANGED,
      message: 'تم تأكيد طلبك، وسيتم البدء بتجهيزه قريباً.',
    });
    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_type: 'order', entity_id: order.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      user_id: admin.id,
      action: 'order.approve',
      entity_type: 'order',
      entity_id: order.id,
    });
  });

  it('returns 404 when approving a missing order', async () => {
    await expect(adminOrders.approve(2147483646, admin.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each([
    ['confirmed', { status: 'confirmed' as OrderStatus, payment_status: 'unpaid' as const, method: 'cash', orderType: 'regular' as OrderType }],
    ['cancelled', { status: 'cancelled' as OrderStatus, payment_status: 'unpaid' as const, method: 'cash', orderType: 'regular' as OrderType }],
    ['delivered', { status: 'delivered' as OrderStatus, payment_status: 'unpaid' as const, method: 'cash', orderType: 'regular' as OrderType }],
    ['preparing', { status: 'preparing' as OrderStatus, payment_status: 'unpaid' as const, method: 'cash', orderType: 'regular' as OrderType }],
    ['ready', { status: 'ready' as OrderStatus, payment_status: 'unpaid' as const, method: 'cash', orderType: 'regular' as OrderType }],
    ['out for delivery', { status: 'out_for_delivery' as OrderStatus, payment_status: 'unpaid' as const, method: 'cash', orderType: 'regular' as OrderType }],
    ['electronic', { status: 'pending' as OrderStatus, payment_status: 'unpaid' as const, method: 'electronic', orderType: 'regular' as OrderType }],
    ['confirmed electronic', { status: 'confirmed' as OrderStatus, payment_status: 'paid' as const, method: 'electronic', orderType: 'regular' as OrderType }],
    ['shipping', { status: 'pending' as OrderStatus, payment_status: 'unpaid' as const, method: 'cash', orderType: 'shipping' as OrderType }],
    ['already paid', { status: 'pending' as OrderStatus, payment_status: 'paid' as const, method: 'cash', orderType: 'regular' as OrderType }],
  ] as const)('rejects approval of a %s order with 409 and writes nothing', async (_label, input) => {
    const order = await saveOrder({
      status: input.status,
      payment_status: input.payment_status,
      payment_method_id: input.method === 'cash' ? cash.id : electronic.id,
      order_type: input.orderType,
    });

    await expect(adminOrders.approve(order.id, admin.id)).rejects.toMatchObject({
      response: { code: 'INVALID_STATE_TRANSITION' },
    });
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe(input.status);
    expect(stored.payment_status).toBe(input.payment_status);
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('rolls back approval when the notification insert fails', async () => {
    const order = await saveOrder();

    await expect(notificationFail.approve(order.id, admin.id)).rejects.toThrow(
      'notification write failed',
    );

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('pending');
    expect(stored.payment_status).toBe('unpaid');
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('rolls back approval when the activity insert fails', async () => {
    const order = await saveOrder();

    await expect(activityFail.approve(order.id, admin.id)).rejects.toThrow(
      'activity write failed',
    );

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('pending');
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('rejects a pending order, restores held stock once, and records the reason', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true });
    await addItem(order.id, '2');
    const reason = 'الكمية {reason}';

    const updated = await adminOrders.reject(order.id, admin.id, { reason });

    expect(updated.status).toBe('cancelled');
    expect(updated.cancel_reason).toBe(reason);
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.inventory_held).toBe(false);
    expect(stored.cancel_reason).toBe(reason);
    expect(await stockValue()).toBe(6);
    const timeline = updated.timeline as {
      status: string;
      changed_by: string | null;
      note: string | null;
    }[];
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      status: 'cancelled',
      changed_by: String(admin.id),
      note: null,
    });
    const messages = await db.getRepository(Notification).find({
      where: { order_id: order.id },
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      user_id: customer.id,
      type: NotificationType.ORDER_REJECTED,
      message: `نعتذر، لم نتمكن من قبول طلبك. سبب الرفض: ${reason}`,
    });
    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_type: 'order', entity_id: order.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      user_id: admin.id,
      action: 'order.reject',
      entity_type: 'order',
      entity_id: order.id,
    });
  });

  it('rejects a pending order without restoring stock when inventory is not held', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: false });
    await addItem(order.id, '2');

    const updated = await adminOrders.reject(order.id, admin.id, {
      reason: 'لا حاجة إليه',
    });

    expect(updated.status).toBe('cancelled');
    expect(updated.cancel_reason).toBe('لا حاجة إليه');
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.inventory_held).toBe(false);
    expect(await stockValue()).toBe(4);
    expect(await counts(order.id)).toEqual({
      history: 1,
      notifications: 1,
      activity: 1,
    });
  });

  it('returns 404 when rejecting a missing order', async () => {
    await expect(
      adminOrders.reject(2147483646, admin.id, { reason: 'سبب' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each(['confirmed', 'cancelled', 'delivered', 'preparing', 'ready', 'out_for_delivery'] as const)(
    'rejects rejection of a %s order with 409 and does not restore stock',
    async (status) => {
      await setStock('4');
      const order = await saveOrder({
        status,
        inventory_held: true,
        cancel_reason: status === 'cancelled' ? 'سابق' : null,
      });
      await addItem(order.id, '2');

      try {
        await adminOrders.reject(order.id, admin.id, { reason: 'سبب جديد' });
        throw new Error('expected a conflict');
      } catch (error) {
        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
          code: 'INVALID_STATE_TRANSITION',
        });
      }
      const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
      expect(stored.status).toBe(status);
      expect(stored.inventory_held).toBe(true);
      expect(stored.cancel_reason).toBe(status === 'cancelled' ? 'سابق' : null);
      expect(await stockValue()).toBe(4);
      expect(await counts(order.id)).toEqual({
        history: 0,
        notifications: 0,
        activity: 0,
      });
    },
  );

  it('allows only one concurrent rejection to restore stock', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true });
    await addItem(order.id, '2');

    const [first, second] = await Promise.allSettled([
      adminOrders.reject(order.id, admin.id, { reason: 'أ' }),
      adminOrders.reject(order.id, admin.id, { reason: 'ب' }),
    ]);
    const fulfilled = [first, second].filter((result) => result.status === 'fulfilled');
    const rejected = [first, second].filter((result) => result.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );
    expect(
      (rejected[0] as PromiseRejectedResult).reason?.response?.code,
    ).toBe('INVALID_STATE_TRANSITION');
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('cancelled');
    expect(stored.inventory_held).toBe(false);
    expect(['أ', 'ب']).toContain(stored.cancel_reason);
    expect(await stockValue()).toBe(6);
    const histories = await db.getRepository(OrderStatusHistory).find({
      where: { order_id: order.id, status: 'cancelled' },
    });
    expect(histories).toHaveLength(1);
    expect(await db.getRepository(Notification).count({ where: { order_id: order.id } })).toBe(1);
    expect(
      await db.getRepository(ActivityLog).count({
        where: { entity_type: 'order', entity_id: order.id, action: 'order.reject' },
      }),
    ).toBe(1);
  });

  it('rolls back rejection when stock restoration fails', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true });
    await addItem(order.id, '2');

    await expect(
      stockFail.reject(order.id, admin.id, { reason: 'سبب' }),
    ).rejects.toThrow('stock restore failed');

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('pending');
    expect(stored.inventory_held).toBe(true);
    expect(stored.cancel_reason).toBeNull();
    expect(await stockValue()).toBe(4);
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('rolls back rejection and restored stock when the notification insert fails', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true });
    await addItem(order.id, '2');

    await expect(
      notificationFail.reject(order.id, admin.id, { reason: 'سبب' }),
    ).rejects.toThrow('notification write failed');

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('pending');
    expect(stored.inventory_held).toBe(true);
    expect(await stockValue()).toBe(4);
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('rolls back rejection and restored stock when the activity insert fails', async () => {
    await setStock('4');
    const order = await saveOrder({ inventory_held: true });
    await addItem(order.id, '2');

    await expect(
      activityFail.reject(order.id, admin.id, { reason: 'سبب' }),
    ).rejects.toThrow('activity write failed');

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('pending');
    expect(stored.inventory_held).toBe(true);
    expect(await stockValue()).toBe(4);
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });
});
