import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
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
    'Admin order shipment integration tests require a configured _test database',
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

describeDatabase('Admin order shipment against PostgreSQL', () => {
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
      last_name: 'شحنة',
      password_hash: `argon2id-admin-order-shipment-${suffix}`,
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
      name: `admin-order-shipment-${suffix}`,
      status: 'active',
    });
    category = await db.getRepository(Category).save({
      name: `admin-order-shipment-${suffix}`,
      status: 'active',
      allows_shipping: true,
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `admin-order-shipment-${suffix}`,
      price: '10.00',
      sale_unit: 'كيلو',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '4',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: true,
      channel_event: false,
    });
    cash = await db.getRepository(PaymentMethod).save({
      name: `cash-shipment-${suffix}`,
      type: PaymentMethodType.CashOnDelivery,
      isActive: true,
    });
    country = await db.getRepository(ShippingCountry).save({
      name: `admin-order-shipment-${suffix}`,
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
      order_type: 'shipping' as OrderType,
      is_scheduled: false,
      is_gift: false,
      status: 'pending' as OrderStatus,
      payment_status: 'paid' as const,
      payment_method_id: cash.id,
      subtotal: '10.00',
      fee_amount: '12.00',
      total_amount: '22.00',
      inventory_held: true,
      delivery_responsible_note: 'عند الباب',
      ...values,
    });
  }

  function saveShipment(
    orderId: number,
    tracking: string | null = null,
    company: string | null = null,
  ) {
    return db.getRepository(OrderShippingDetail).save({
      order_id: orderId,
      shipping_country_id: country.id,
      recipient_city: 'عمّان',
      recipient_name: 'هدى',
      recipient_phone: '+962790000000',
      recipient_address: 'شارع الملك',
      preferred_send_date: '2026-12-03',
      shipping_notes: 'عند الاستلام',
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

  it('persists tracking and company on an existing shipping-details row', async () => {
    const order = await saveOrder({ status: 'confirmed' });
    await saveShipment(order.id);

    const updated = await adminOrders.setShipment(order.id, admin.id, {
      tracking_number: 'TRK-1',
      shipping_company_name: 'أرامكس',
    });

    const stored = await db.getRepository(OrderShippingDetail).findOneByOrFail({
      order_id: order.id,
    });
    expect(stored.tracking_number).toBe('TRK-1');
    expect(stored.shipping_company_name).toBe('أرامكس');
    expect(stored.recipient_name).toBe('هدى');
    expect(stored.recipient_phone).toBe('+962790000000');
    expect(stored.recipient_city).toBe('عمّان');
    expect(stored.recipient_address).toBe('شارع الملك');
    expect(updated.status).toBe('confirmed');
    expect(updated.shipping?.tracking_number).toBe('TRK-1');
    expect(updated.shipping?.shipping_company_name).toBe('أرامكس');

    const orderRow = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(orderRow.status).toBe('confirmed');
    expect(orderRow.delivery_responsible_note).toBe('عند الباب');
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 1,
    });
    const logs = await db.getRepository(ActivityLog).find({
      where: { entity_type: 'order', entity_id: order.id },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.action).toBe('order.shipment.update');
    expect(logs[0]?.user_id).toBe(admin.id);
  });

  it('replaces an existing tracking number', async () => {
    const order = await saveOrder();
    await saveShipment(order.id, 'OLD-1', 'بريد');

    await adminOrders.setShipment(order.id, admin.id, {
      tracking_number: 'NEW-2',
    });

    const stored = await db.getRepository(OrderShippingDetail).findOneByOrFail({
      order_id: order.id,
    });
    expect(stored.tracking_number).toBe('NEW-2');
    expect(stored.shipping_company_name).toBe('بريد');
  });

  it('preserves the company name when the property is omitted', async () => {
    const order = await saveOrder();
    await saveShipment(order.id, null, 'بريد');

    await adminOrders.setShipment(order.id, admin.id, {
      tracking_number: 'TRK-1',
    });

    const stored = await db.getRepository(OrderShippingDetail).findOneByOrFail({
      order_id: order.id,
    });
    expect(stored.shipping_company_name).toBe('بريد');
  });

  it('clears the company name when the property is null', async () => {
    const order = await saveOrder();
    await saveShipment(order.id, null, 'بريد');

    await adminOrders.setShipment(order.id, admin.id, {
      tracking_number: 'TRK-1',
      shipping_company_name: null,
    });

    const stored = await db.getRepository(OrderShippingDetail).findOneByOrFail({
      order_id: order.id,
    });
    expect(stored.shipping_company_name).toBeNull();
  });

  it('stores an empty company name unchanged', async () => {
    const order = await saveOrder();
    await saveShipment(order.id, null, 'بريد');

    await adminOrders.setShipment(order.id, admin.id, {
      tracking_number: 'TRK-1',
      shipping_company_name: '',
    });

    const stored = await db.getRepository(OrderShippingDetail).findOneByOrFail({
      order_id: order.id,
    });
    expect(stored.shipping_company_name).toBe('');
  });

  it('rejects a non-shipping order and writes nothing', async () => {
    const order = await saveOrder({ order_type: 'regular', status: 'ready' });
    await saveShipment(order.id);

    await expect(
      adminOrders.setShipment(order.id, admin.id, { tracking_number: 'TRK-1' }),
    ).rejects.toMatchObject({
      response: {
        code: 'INVALID_STATE_TRANSITION',
        message: 'لا يمكن تسجيل بيانات الشحنة لهذا النوع من الطلبات.',
      },
    });
    expect(
      await db.getRepository(OrderShippingDetail).findOneByOrFail({
        order_id: order.id,
      }),
    ).toMatchObject({ tracking_number: null, shipping_company_name: null });
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('returns 404 when the shipping-details row is missing and does not create one', async () => {
    const order = await saveOrder();

    await expect(
      adminOrders.setShipment(order.id, admin.id, { tracking_number: 'TRK-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      await db.getRepository(OrderShippingDetail).findOne({
        where: { order_id: order.id },
      }),
    ).toBeNull();
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('returns 404 when the order does not exist', async () => {
    await expect(
      adminOrders.setShipment(2147483646, admin.id, { tracking_number: 'TRK-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rolls back the shipment update when the activity insert fails', async () => {
    const order = await saveOrder();
    await saveShipment(order.id, null, 'بريد');

    await expect(
      activityFail.setShipment(order.id, admin.id, {
        tracking_number: 'TRK-1',
        shipping_company_name: 'أرامكس',
      }),
    ).rejects.toThrow('activity write failed');

    const stored = await db.getRepository(OrderShippingDetail).findOneByOrFail({
      order_id: order.id,
    });
    expect(stored.tracking_number).toBeNull();
    expect(stored.shipping_company_name).toBe('بريد');
    expect(await counts(order.id)).toEqual({
      history: 0,
      notifications: 0,
      activity: 0,
    });
  });

  it('lets Stage 4 move ready to out_for_delivery after tracking is recorded through shipment', async () => {
    const order = await saveOrder({ status: 'confirmed', payment_status: 'paid' });
    await saveShipment(order.id);

    await adminOrders.setShipment(order.id, admin.id, {
      tracking_number: 'TRK-FLOW',
      shipping_company_name: 'أرامكس',
    });
    const afterShipment = await db.getRepository(Order).findOneByOrFail({
      id: order.id,
    });
    expect(afterShipment.status).toBe('confirmed');

    const preparing = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'preparing',
    });
    expect(preparing.status).toBe('preparing');

    const ready = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'ready',
    });
    expect(ready.status).toBe('ready');

    const handed = await adminOrders.updateStatus(order.id, admin.id, {
      status: 'out_for_delivery',
    });
    expect(handed.status).toBe('out_for_delivery');
    expect(handed.shipping?.tracking_number).toBe('TRK-FLOW');

    const stored = await db.getRepository(Order).findOneByOrFail({ id: order.id });
    expect(stored.status).toBe('out_for_delivery');
    const shipment = await db.getRepository(OrderShippingDetail).findOneByOrFail({
      order_id: order.id,
    });
    expect(shipment.tracking_number).toBe('TRK-FLOW');
  });
});
