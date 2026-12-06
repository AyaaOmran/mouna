import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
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
import { Notification } from '../project/src/modules/identity/entities/notification.entity.js';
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
    'Admin order refund integration tests require a configured _test database',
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

describeDatabase('Admin order refunds against PostgreSQL', () => {
  let db: DataSource;
  let adminOrders: AdminOrdersService;
  let activityFail: AdminOrdersService;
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
    const refunds = new OrderRefundService();
    const notifications = new NotificationWriter();
    const stock = { restoreStockForOrder: async () => undefined } as never;
    adminOrders = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogService(),
      notifications,
      stock,
      refunds,
    );
    activityFail = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogThenFail(),
      notifications,
      stock,
      refunds,
    );

    const person = {
      first_name: 'اختبار',
      last_name: 'استرداد',
      password_hash: `argon2id-admin-order-refund-${suffix}`,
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
      name: `admin-order-refund-${suffix}`,
      status: 'active',
    });
    category = await db.getRepository(Category).save({
      name: `admin-order-refund-${suffix}`,
      status: 'active',
      allows_shipping: false,
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `admin-order-refund-${suffix}`,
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
      name: `cash-refund-${suffix}`,
      type: PaymentMethodType.CashOnDelivery,
      isActive: true,
    });
    electronic = await db.getRepository(PaymentMethod).save({
      name: `electronic-refund-${suffix}`,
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
        await db.query(`DELETE FROM activity_logs WHERE user_id = $1`, [
          admin?.id ?? 0,
        ]);
        await db.query(`DELETE FROM refunds WHERE order_id IN ${orders}`, [
          grandma.id,
        ]);
        await db.query(
          `DELETE FROM payment_transactions WHERE order_id IN ${orders}`,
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
      status: 'confirmed' as OrderStatus,
      payment_status: 'paid' as const,
      payment_method_id: electronic.id,
      subtotal: '15.00',
      fee_amount: '0.00',
      total_amount: '15.00',
      inventory_held: false,
      ...values,
    });
  }

  function addTransaction(
    orderId: number,
    amount: string,
    status: 'pending' | 'succeeded' | 'failed',
  ) {
    return db.getRepository(PaymentTransaction).save({
      order_id: orderId,
      subscription_id: null,
      payment_method_id: electronic.id,
      gateway_reference: `refund-${suffix}-${randomUUID()}`,
      amount,
      status,
      failure_reason: status === 'failed' ? 'رفض' : null,
    });
  }

  function addRefund(orderId: number, amount: string) {
    return db.getRepository(Refund).save({
      order_id: orderId,
      subscription_id: null,
      amount,
      reason: 'سابق',
      recorded_by: admin.id,
      recorded_at: new Date('2026-12-01T00:00:00.000Z'),
    });
  }

  async function storedOrder(orderId: number) {
    return db.getRepository(Order).findOneByOrFail({ id: orderId });
  }

  async function refundsFor(orderId: number) {
    return db.getRepository(Refund).find({
      where: { order_id: orderId },
      order: { id: 'ASC' },
    });
  }

  async function notificationCount(orderId: number) {
    return db.getRepository(Notification).count({ where: { order_id: orderId } });
  }

  it('refunds a succeeded electronic payment and serializes ids as strings', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');

    const recorded = await adminOrders.recordRefund(order.id, admin.id, {
      amount: 15,
      reason: 'استرداد كامل',
    });

    expect(recorded).toMatchObject({
      order_id: String(order.id),
      subscription_id: null,
      amount: 15,
      reason: 'استرداد كامل',
      recorded_by: String(admin.id),
    });
    expect(typeof recorded.id).toBe('string');
    expect(typeof recorded.recorded_at).toBe('string');
    const stored = await storedOrder(order.id);
    expect(stored.payment_status).toBe('refunded');
    expect(stored.status).toBe('confirmed');
    const logs = await db.getRepository(ActivityLog).find({
      where: { action: 'refund.create', entity_type: 'refund' },
    });
    expect(logs.some((row) => row.entity_id === Number(recorded.id))).toBe(true);
    expect(await notificationCount(order.id)).toBe(0);
  });

  it('leaves payment_status paid after a partial electronic refund', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 5,
      reason: 'جزء',
    });

    const stored = await storedOrder(order.id);
    expect(stored.payment_status).toBe('paid');
    expect(stored.status).toBe('confirmed');
    expect((await refundsFor(order.id)).map((row) => row.amount)).toEqual([
      '5.00',
    ]);
    expect(await notificationCount(order.id)).toBe(0);
  });

  it('accumulates multiple partial refunds until payment_status becomes refunded', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 10.1,
      reason: 'جزء 1',
    });
    expect((await storedOrder(order.id)).payment_status).toBe('paid');

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 4.9,
      reason: 'جزء 2',
    });
    expect((await storedOrder(order.id)).payment_status).toBe('refunded');
    expect((await refundsFor(order.id)).map((row) => Number(row.amount))).toEqual([
      10.1, 4.9,
    ]);
  });

  it('ignores pending and failed transactions when computing eligibility', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'pending');
    await addTransaction(order.id, '15.00', 'failed');

    await expect(
      adminOrders.recordRefund(order.id, admin.id, {
        amount: 1,
        reason: 'غير مؤهل',
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'CONFLICT',
        message: 'مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي',
      },
    });
    expect(await refundsFor(order.id)).toEqual([]);

    const captured = await saveOrder();
    await addTransaction(captured.id, '15.00', 'succeeded');
    await addTransaction(captured.id, '20.00', 'pending');
    await addTransaction(captured.id, '20.00', 'failed');
    await adminOrders.recordRefund(captured.id, admin.id, {
      amount: 15,
      reason: 'نجح فقط',
    });
    expect((await storedOrder(captured.id)).payment_status).toBe('refunded');
  });

  it('sums multiple succeeded electronic transactions', async () => {
    const order = await saveOrder({ total_amount: '15.50', subtotal: '15.50' });
    await addTransaction(order.id, '10.00', 'succeeded');
    await addTransaction(order.id, '5.50', 'succeeded');

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 15.5,
      reason: 'مجموع',
    });

    expect((await storedOrder(order.id)).payment_status).toBe('refunded');
  });

  it('rejects an amount above the remaining electronic balance', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');
    await addRefund(order.id, '10.00');

    try {
      await adminOrders.recordRefund(order.id, admin.id, {
        amount: 5.01,
        reason: 'زيادة',
      });
      throw new Error('expected a conflict');
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: 'CONFLICT',
        message: 'مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي',
      });
    }
    expect((await refundsFor(order.id)).map((row) => row.amount)).toEqual([
      '10.00',
    ]);
    expect((await storedOrder(order.id)).payment_status).toBe('paid');
  });

  it('refunds a late succeeded transaction while payment_status is still unpaid', async () => {
    const order = await saveOrder({
      status: 'cancelled',
      payment_status: 'unpaid',
    });
    await addTransaction(order.id, '15.00', 'succeeded');

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 15,
      reason: 'متأخر',
    });

    const stored = await storedOrder(order.id);
    expect(stored.status).toBe('cancelled');
    expect(stored.payment_status).toBe('refunded');
    expect(
      await db.getRepository(OrderStatusHistory).count({
        where: { order_id: order.id },
      }),
    ).toBe(0);
  });

  it('does not reopen a cancelled order when recording a partial refund', async () => {
    const order = await saveOrder({ status: 'cancelled' });
    await addTransaction(order.id, '15.00', 'succeeded');

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 3,
      reason: 'جزء ملغى',
    });

    const stored = await storedOrder(order.id);
    expect(stored.status).toBe('cancelled');
    expect(stored.payment_status).toBe('paid');
  });

  it('refunds a paid cash order without changing fulfillment status', async () => {
    const order = await saveOrder({
      payment_method_id: cash.id,
      status: 'preparing',
    });

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 15,
      reason: 'نقدي كامل',
    });

    const stored = await storedOrder(order.id);
    expect(stored.payment_status).toBe('refunded');
    expect(stored.status).toBe('preparing');
    expect(await notificationCount(order.id)).toBe(0);
  });

  it('leaves a partial cash refund paid and marks refunded only when complete', async () => {
    const order = await saveOrder({ payment_method_id: cash.id });

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 6,
      reason: 'نقدي جزء',
    });
    expect((await storedOrder(order.id)).payment_status).toBe('paid');

    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 9,
      reason: 'نقدي باقي',
    });
    expect((await storedOrder(order.id)).payment_status).toBe('refunded');
  });

  it('rejects an unpaid cash order', async () => {
    const order = await saveOrder({
      payment_method_id: cash.id,
      payment_status: 'unpaid',
      status: 'confirmed',
    });

    await expect(
      adminOrders.recordRefund(order.id, admin.id, {
        amount: 1,
        reason: 'غير محصّل',
      }),
    ).rejects.toMatchObject({
      response: { code: 'CONFLICT' },
    });
    expect(await refundsFor(order.id)).toEqual([]);
  });

  it('fails closed when a cash order also has succeeded electronic transactions', async () => {
    const order = await saveOrder({ payment_method_id: cash.id });
    await addTransaction(order.id, '15.00', 'succeeded');

    await expect(
      adminOrders.recordRefund(order.id, admin.id, {
        amount: 1,
        reason: 'تعارض',
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'CONFLICT',
        message: 'لا يمكن تسجيل الاسترداد بسبب تعارض طريقة الدفع مع معاملات الدفع',
      },
    });
    expect(await refundsFor(order.id)).toEqual([]);
    expect((await storedOrder(order.id)).payment_status).toBe('paid');
  });

  it('counts existing refund records toward the remaining balance', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');
    await addRefund(order.id, '14.99');

    await expect(
      adminOrders.recordRefund(order.id, admin.id, {
        amount: 0.02,
        reason: 'زيادة',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 0.01,
      reason: 'باقي',
    });
    expect((await storedOrder(order.id)).payment_status).toBe('refunded');
  });

  it('allows a further refund after refunded when another succeeded capture exists', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');
    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 15,
      reason: 'كامل أولاً',
    });
    expect((await storedOrder(order.id)).payment_status).toBe('refunded');

    await addTransaction(order.id, '4.00', 'succeeded');
    await adminOrders.recordRefund(order.id, admin.id, {
      amount: 4,
      reason: 'لاحق',
    });

    const stored = await storedOrder(order.id);
    expect(stored.payment_status).toBe('refunded');
    expect(stored.status).toBe('confirmed');
    expect(await refundsFor(order.id)).toHaveLength(2);
  });

  it('lets only one concurrent full refund succeed', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');

    const results = await Promise.allSettled([
      adminOrders.recordRefund(order.id, admin.id, {
        amount: 15,
        reason: 'سباق 1',
      }),
      adminOrders.recordRefund(order.id, admin.id, {
        amount: 15,
        reason: 'سباق 2',
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(
      1,
    );
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') {
      expect(rejected.reason).toMatchObject({
        response: { code: 'CONFLICT' },
      });
    }
    expect(await refundsFor(order.id)).toHaveLength(1);
    expect((await storedOrder(order.id)).payment_status).toBe('refunded');
  });

  it('returns 404 when refunding a missing order', async () => {
    await expect(
      adminOrders.recordRefund(2147483646, admin.id, {
        amount: 1,
        reason: 'سبب',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rolls back the refund insert and payment status when activity logging fails', async () => {
    const order = await saveOrder();
    await addTransaction(order.id, '15.00', 'succeeded');

    await expect(
      activityFail.recordRefund(order.id, admin.id, {
        amount: 15,
        reason: 'فشل السجل',
      }),
    ).rejects.toThrow('activity write failed');

    const stored = await storedOrder(order.id);
    expect(stored.payment_status).toBe('paid');
    expect(await refundsFor(order.id)).toEqual([]);
    expect(await notificationCount(order.id)).toBe(0);
  });
});
