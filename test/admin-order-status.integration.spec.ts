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
import type { FulfillmentStatus } from '../project/src/modules/orders/dto/order-status-update-request.dto.js';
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

const MESSAGES: Record<FulfillmentStatus, string> = {
  preparing: 'بدأنا بتحضير طلبك.',
  ready: 'طلبك أصبح جاهزاً.',
  out_for_delivery: 'طلبك أصبح في الطريق إليك.',
  delivered: 'تم تسليم طلبك. نتمنى أن تنال منتجاتنا إعجابك.',
};

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error(
    'Admin order status integration tests require a configured _test database',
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
  override async orderFulfillmentChanged(
    manager: EntityManager,
    customerId: number,
    orderId: number,
    status: FulfillmentStatus,
  ): Promise<void> {
    await super.orderFulfillmentChanged(manager, customerId, orderId, status);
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

describeDatabase('Admin order fulfillment status against PostgreSQL', () => {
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
  let country: ShippingCountry;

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
      last_name: 'حالة',
      password_hash: `argon2id-admin-order-status-${suffix}`,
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
      name: `admin-order-status-${suffix}`,
      status: 'active',
    });
    category = await db.getRepository(Category).save({
      name: `admin-order-status-${suffix}`,
      status: 'active',
      allows_shipping: false,
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `admin-order-status-${suffix}`,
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
      name: `cash-status-${suffix}`,
      type: PaymentMethodType.CashOnDelivery,
      isActive: true,
    });
    country = await db.getRepository(ShippingCountry).save({
      name: `admin-order-status-${suffix}`,
      fee: '12.00',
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
        await db.query(
          `DELETE FROM order_shipping_details WHERE order_id IN ${orders}`,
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
      if (country?.id) await db.getRepository(ShippingCountry).delete(country.id);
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
      status: 'confirmed' as OrderStatus,
      payment_status: 'unpaid' as const,
      payment_method_id: cash.id,
      subtotal: '10.00',
      fee_amount: '0.00',
      total_amount: '10.00',
      inventory_held: true,
      ...values,
    });
  }

  function saveShipment(
    orderId: number,
    tracking: string | null,
    company: string | null = null,
  ) {
    return db.getRepository(OrderShippingDetail).save({
      order_id: orderId,
      shipping_country_id: country.id,
      recipient_city: 'عمّان',
      recipient_name: 'هدى',
      recipient_phone: '+962790000000',
      recipient_address: 'شارع',
      shipping_company_name: company,
      tracking_number: tracking,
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

  async function expectUntouched(order: Order) {
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe(order.status);
    expect(stored.payment_status).toBe(order.payment_status);
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  }

  it('walks one step at a time and records history, notification, and activity', async () => {
    const order = await saveOrder({ is_scheduled: true, is_gift: true });
    const maxNote = `  ${'م'.repeat(998)}`;

    const preparing = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'preparing',
    });
    expect(preparing.status).toBe('preparing');
    expect(preparing.payment_status).toBe('unpaid');

    const ready = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'ready',
      note: '',
    });
    expect(ready.status).toBe('ready');

    const handed = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'out_for_delivery',
      note: '  سرّ الإدارة  ',
    });
    expect(handed.status).toBe('out_for_delivery');

    const delivered = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'delivered',
      note: maxNote,
    });
    expect(delivered.status).toBe('delivered');

    const timeline = await db.getRepository(OrderStatusHistory).find({
      where: { order_id: order.id },
      order: { id: 'ASC' },
    });
    expect(timeline.map((row) => row.status)).toEqual([
      'preparing',
      'ready',
      'out_for_delivery',
      'delivered',
    ]);
    expect(timeline.map((row) => row.changed_by)).toEqual([
      admin.id,
      admin.id,
      admin.id,
      admin.id,
    ]);
    expect(timeline.map((row) => row.note)).toEqual([
      null,
      '',
      '  سرّ الإدارة  ',
      maxNote,
    ]);

    const messages = await db.getRepository(Notification).find({
      where: { order_id: order.id },
      order: { id: 'ASC' },
    });
    expect(messages.map((row) => row.message)).toEqual([
      MESSAGES.preparing,
      MESSAGES.ready,
      MESSAGES.out_for_delivery,
      MESSAGES.delivered,
    ]);
    expect(messages.every((row) => row.user_id === customer.id)).toBe(true);
    expect(messages.every((row) => row.type === NotificationType.ORDER_STATUS_CHANGED)).toBe(true);
    expect(messages.some((row) => row.message.includes('سرّ'))).toBe(false);

    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_type: 'order', entity_id: order.id },
      order: { id: 'ASC' },
    });
    expect(logs).toHaveLength(4);
    expect(logs.every((row) => row.action === 'order.status.update')).toBe(true);
    expect(logs.every((row) => row.user_id === admin.id)).toBe(true);
  });

  it.each([
    ['event', { order_type: 'event' as OrderType }],
    ['gift', { is_gift: true }],
    ['scheduled', { is_scheduled: true }],
  ])('advances a confirmed %s order to preparing', async (_label, values) => {
    const order = await saveOrder(values);

    const updated = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'preparing',
    });

    expect(updated.status).toBe('preparing');
    const messages = await db.getRepository(Notification).find({
      where: { order_id: order.id },
    });
    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toBe(MESSAGES.preparing);
  });

  it('delivers an order that is already out for delivery without a shipment row', async () => {
    const order = await saveOrder({ status: 'out_for_delivery', payment_status: 'paid' });

    const updated = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'delivered',
    });

    expect(updated.status).toBe('delivered');
    expect(await counts(order.id)).toEqual({
      history: 1,
      notifications: 1,
      activity: 1,
    });
  });

  it.each([
    ['pending', { status: 'pending' as OrderStatus }, 'preparing'],
    ['skip', { status: 'confirmed' as OrderStatus }, 'ready'],
    ['repeat', { status: 'preparing' as OrderStatus }, 'preparing'],
    ['cancelled', { status: 'cancelled' as OrderStatus }, 'preparing'],
    ['delivered', { status: 'delivered' as OrderStatus }, 'delivered'],
  ] as const)('rejects a %s transition and writes nothing', async (_label, values, requested) => {
    const order = await saveOrder(values);

    await expect(
      adminOrders.updateStatus(order.id, admin.id, { status: requested }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expectUntouched(order);
  });

  it('rejects every next step when the order is refunded', async () => {
    const order = await saveOrder({ payment_status: 'refunded' });

    await expect(
      adminOrders.updateStatus(order.id, admin.id, { status: 'preparing' }),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_STATE_TRANSITION' },
    });
    await expectUntouched(order);
  });

  it.each([
    ['absent', null, null],
    ['blank', '', 'بريد'],
    ['company only', null, 'بريد'],
  ] as const)(
    'rejects out_for_delivery for a shipping order when tracking is %s',
    async (_label, tracking, company) => {
      const order = await saveOrder({
        order_type: 'shipping',
        status: 'ready',
        payment_status: 'paid',
      });
      if (tracking !== null || company !== null) {
        await saveShipment(order.id, tracking, company);
      }

      await expect(
        adminOrders.updateStatus(order.id, admin.id, { status: 'out_for_delivery' }),
      ).rejects.toMatchObject({
        response: {
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن إخراج الطلب للتوصيل قبل تسجيل رقم التتبع',
        },
      });
      await expectUntouched(order);
    },
  );

  it.each(['regular', 'event'] as const)(
    'walks a confirmed %s order to delivered without shipment details',
    async (orderType) => {
      const order = await saveOrder({
        order_type: orderType,
        status: 'confirmed',
        payment_status: 'paid',
      });

      expect(
        (await adminOrders.updateStatus(order.id, admin.id, { status: 'preparing' }))
          .status,
      ).toBe('preparing');
      expect(
        (await adminOrders.updateStatus(order.id, admin.id, { status: 'ready' })).status,
      ).toBe('ready');
      expect(
        (
          await adminOrders.updateStatus(order.id, admin.id, {
            status: 'out_for_delivery',
          })
        ).status,
      ).toBe('out_for_delivery');
      expect(
        (await adminOrders.updateStatus(order.id, admin.id, { status: 'delivered' }))
          .status,
      ).toBe('delivered');

      expect(
        await db.getRepository(OrderShippingDetail).findOne({
          where: { order_id: order.id },
        }),
      ).toBeNull();
      const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
      expect(stored.status).toBe('delivered');
    },
  );

  it('returns 404 when the order does not exist', async () => {
    await expect(
      adminOrders.updateStatus(2147483646, admin.id, { status: 'preparing' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rolls back the status change when the notification insert fails', async () => {
    const order = await saveOrder();

    await expect(
      notificationFail.updateStatus(order.id, admin.id, { status: 'preparing' }),
    ).rejects.toThrow('notification write failed');
    await expectUntouched(order);
  });

  it('rolls back the status change when the activity insert fails', async () => {
    const order = await saveOrder();

    await expect(
      activityFail.updateStatus(order.id, admin.id, { status: 'preparing' }),
    ).rejects.toThrow('activity write failed');
    await expectUntouched(order);
  });

  it('lets only one of two concurrent requests take the same step', async () => {
    const order = await saveOrder();

    const results = await Promise.allSettled([
      adminOrders.updateStatus(order.id, admin.id, { status: 'preparing' }),
      adminOrders.updateStatus(order.id, admin.id, { status: 'preparing' }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') {
      expect(rejected.reason).toMatchObject({
        response: { code: 'INVALID_STATE_TRANSITION' },
      });
    }
    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('preparing');
    expect(await counts(order.id)).toEqual({
      history: 1,
      notifications: 1,
      activity: 1,
    });
  });

  it('does not skip preparing when a later step races the first step', async () => {
    const order = await saveOrder();

    await Promise.allSettled([
      adminOrders.updateStatus(order.id, admin.id, { status: 'preparing' }),
      adminOrders.updateStatus(order.id, admin.id, { status: 'ready' }),
    ]);

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    const timeline = await db.getRepository(OrderStatusHistory).find({
      where: { order_id: order.id },
      order: { id: 'ASC' },
    });
    expect(['preparing', 'ready']).toContain(stored.status);
    expect(timeline[0]?.status).toBe('preparing');
    if (stored.status === 'preparing') {
      expect(timeline.map((row) => row.status)).toEqual(['preparing']);
    } else {
      expect(timeline.map((row) => row.status)).toEqual(['preparing', 'ready']);
    }
    expect(await counts(order.id)).toEqual({
      history: timeline.length,
      notifications: timeline.length,
      activity: timeline.length,
    });
  });
});
