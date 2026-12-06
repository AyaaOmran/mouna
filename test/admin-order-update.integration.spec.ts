import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, type EntityManager } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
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
import type { OrderStatus } from '../project/src/modules/orders/entities/order-enums.js';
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
    'Admin order update integration tests require a configured _test database',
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

describeDatabase('Admin order update against PostgreSQL', () => {
  let db: DataSource;
  let adminOrders: AdminOrdersService;
  let failingOrders: AdminOrdersService;
  const suffix = randomUUID();
  let grandma: Grandma;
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
    const notifications = new NotificationWriter();
    const stock = { restoreStockForOrder: async () => undefined } as never;
    const refunds = new OrderRefundService();
    adminOrders = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogService(),
      notifications,
      stock,
      refunds,
    );
    failingOrders = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogThenFail(),
      notifications,
      stock,
      refunds,
    );

    const person = {
      first_name: 'اختبار',
      last_name: 'تحديث',
      password_hash: `argon2id-admin-order-update-${suffix}`,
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
      name: `admin-order-update-${suffix}`,
      status: 'active',
    });
    cash = await db.getRepository(PaymentMethod).save({
      name: `cash-${suffix}`,
      type: PaymentMethodType.CashOnDelivery,
      isActive: true,
    });
    electronic = await db.getRepository(PaymentMethod).save({
      name: `electronic-${suffix}`,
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
        await db.query(`DELETE FROM orders WHERE grandma_id = $1`, [grandma.id]);
        await db.getRepository(Grandma).delete(grandma.id);
      }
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
      order_type: 'regular',
      is_scheduled: false,
      is_gift: false,
      status: 'pending',
      payment_status: 'unpaid',
      payment_method_id: cash.id,
      subtotal: '10.00',
      fee_amount: '0.00',
      total_amount: '10.00',
      inventory_held: false,
      delivery_responsible_note: 'الأصل',
      ...values,
    });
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

  it('confirms a pending cash order, records one history row, and notifies once', async () => {
    const order = await saveOrder();
    await db.getRepository(OrderStatusHistory).save({
      order_id: order.id,
      status: 'pending',
      changed_by: customer.id,
      note: null,
    });

    const updated = await adminOrders.update(order.id, admin.id, {
      payment_status: 'paid',
    });

    expect(updated.status).toBe('confirmed');
    expect(updated.payment_status).toBe('paid');
    expect(updated.delivery_responsible_note).toBe('الأصل');
    const timeline = updated.timeline as { status: string; changed_by: string | null }[];
    expect(timeline).toHaveLength(2);
    expect(timeline[1]).toMatchObject({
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
      message: 'تم تأكيد طلبك بعد نجاح الدفع',
    });
    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_id: order.id },
      order: { id: 'ASC' },
    });
    expect(logs.map((row) => row.action)).toEqual(['order.payment.mark_paid']);
    expect(logs[0]?.user_id).toBe(admin.id);
  });

  it('marks a confirmed cash order paid without another history row or notification', async () => {
    const order = await saveOrder({ status: 'confirmed' });
    await db.getRepository(OrderStatusHistory).save({
      order_id: order.id,
      status: 'confirmed',
      changed_by: admin.id,
      note: null,
    });

    const updated = await adminOrders.update(order.id, admin.id, {
      payment_status: 'paid',
    });

    expect(updated.status).toBe('confirmed');
    expect(updated.payment_status).toBe('paid');
    expect(updated.timeline).toHaveLength(1);
    expect(await db.getRepository(Notification).count({ where: { order_id: order.id } })).toBe(0);
    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_type: 'order', entity_id: order.id },
    });
    expect(logs.map((row) => row.action)).toEqual(['order.payment.mark_paid']);
  });

  it.each([
    ['electronic', { paymentMethod: 'electronic', status: 'pending' as OrderStatus, payment_status: 'unpaid' as const }],
    ['already paid', { paymentMethod: 'cash', status: 'confirmed' as OrderStatus, payment_status: 'paid' as const }],
    ['cancelled', { paymentMethod: 'cash', status: 'cancelled' as OrderStatus, payment_status: 'unpaid' as const }],
    ['delivered', { paymentMethod: 'cash', status: 'delivered' as OrderStatus, payment_status: 'unpaid' as const }],
  ] as const)('rejects a %s order with 409 and writes nothing', async (_label, input) => {
    const order = await saveOrder({
      payment_method_id: input.paymentMethod === 'cash' ? cash.id : electronic.id,
      status: input.status,
      payment_status: input.payment_status,
    });

    await expect(
      adminOrders.update(order.id, admin.id, { payment_status: 'paid' }),
    ).rejects.toBeInstanceOf(ConflictException);
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe(input.status);
    expect(stored.payment_status).toBe(input.payment_status);
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('updates a note without a notification or a status change', async () => {
    const order = await saveOrder({ status: 'preparing' });

    const updated = await adminOrders.update(order.id, admin.id, {
      delivery_responsible_note: null,
    });

    expect(updated.status).toBe('preparing');
    expect(updated.payment_status).toBe('unpaid');
    expect(updated.delivery_responsible_note).toBeNull();
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 1,
    });
    const log = await db.getRepository(ActivityLog).findOneByOrFail({
      entity_id: order.id,
    });
    expect(log.action).toBe('order.delivery_note.update');
  });

  it('applies a note and a pending payment together', async () => {
    const order = await saveOrder();

    const updated = await adminOrders.update(order.id, admin.id, {
      delivery_responsible_note: 'سلّم للجارة',
      payment_status: 'paid',
    });

    expect(updated).toMatchObject({
      status: 'confirmed',
      payment_status: 'paid',
      delivery_responsible_note: 'سلّم للجارة',
    });
    expect(updated.timeline).toHaveLength(1);
    expect(await db.getRepository(Notification).count({ where: { order_id: order.id } })).toBe(1);
    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_id: order.id },
      order: { id: 'ASC' },
    });
    expect(logs.map((row) => row.action)).toEqual([
      'order.delivery_note.update',
      'order.payment.mark_paid',
    ]);
  });

  it('rolls back the order, history, notification, and activity when a related write fails', async () => {
    const order = await saveOrder();

    await expect(
      failingOrders.update(order.id, admin.id, { payment_status: 'paid' }),
    ).rejects.toThrow('activity write failed');

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('pending');
    expect(stored.payment_status).toBe('unpaid');
    expect(stored.delivery_responsible_note).toBe('الأصل');
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });
});
