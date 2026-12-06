import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { DeliveryPeriod } from '../project/src/modules/delivery/entities/delivery-period.entity.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { ShippingCity } from '../project/src/modules/delivery/entities/shipping-city.entity.js';
import { ShippingCountry } from '../project/src/modules/delivery/entities/shipping-country.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import {
  User,
  UserRole,
  UserStatus,
} from '../project/src/modules/identity/entities/user.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { PaymentTransaction } from '../project/src/modules/payments/entities/payment-transaction.entity.js';
import { Refund } from '../project/src/modules/payments/entities/refund.entity.js';
import { ActivityLogService } from '../project/src/modules/identity/activity-log.service.js';
import { NotificationWriter } from '../project/src/modules/identity/notification-writer.service.js';
import { OrderRefundService } from '../project/src/modules/payments/order-refund.service.js';
import { AdminOrdersService } from '../project/src/modules/orders/admin-orders.service.js';
import { OrderEventDetail } from '../project/src/modules/orders/entities/order-event-detail.entity.js';
import { OrderGiftDetail } from '../project/src/modules/orders/entities/order-gift-detail.entity.js';
import { OrderItem } from '../project/src/modules/orders/entities/order-item.entity.js';
import { OrderShippingDetail } from '../project/src/modules/orders/entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import { OrdersService } from '../project/src/modules/orders/orders.service.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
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
    'Admin order integration tests require a configured _test database',
  );
}

const describeDatabase = configured ? describe : describe.skip;

describeDatabase('Admin order reads against PostgreSQL', () => {
  let db: DataSource;
  let adminOrders: AdminOrdersService;
  let customerOrders: OrdersService;
  const suffix = randomUUID();
  const passwordHash = `argon2id-admin-orders-${suffix}`;
  let grandma: Grandma;
  let category: Category;
  let product: Product;
  let zone: DeliveryZone;
  let country: ShippingCountry;
  let paymentMethod: PaymentMethod;
  let customerA: User;
  let customerB: User;
  let viewer: User;
  let detail: Order;
  let boundaryEnd: Order;
  let beforeWindow: Order;
  let afterWindow: Order;
  let eventOrder: Order;
  let giftOrder: Order;
  let shippingOrder: Order;
  let tieLow: Order;
  let tieHigh: Order;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        User,
        Address,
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
    adminOrders = new AdminOrdersService(
      db.getRepository(Order),
      db,
      new ActivityLogService(),
      new NotificationWriter(),
      { restoreStockForOrder: async () => undefined } as never,
      new OrderRefundService(),
    );
    customerOrders = new OrdersService(
      {} as never,
      {} as never,
      {} as never,
      db,
      db.getRepository(Order),
      { reviewsForOrderItems: async () => new Map() } as never,
    );

    const person = {
      first_name: 'اختبار',
      last_name: 'طلبات',
      password_hash: passwordHash,
      status: UserStatus.ACTIVE,
    };
    customerA = await db.getRepository(User).save({
      ...person,
      role: UserRole.CUSTOMER,
      phone: uniqueTestPhone(),
    });
    customerB = await db.getRepository(User).save({
      ...person,
      role: UserRole.CUSTOMER,
      phone: uniqueTestPhone(),
    });
    viewer = await db.getRepository(User).save({
      ...person,
      role: UserRole.ADMIN,
      phone: uniqueTestPhone(),
    });
    category = await db.getRepository(Category).save({
      name: `admin-orders-${suffix}`,
      status: 'active',
      allows_shipping: true,
    });
    grandma = await db.getRepository(Grandma).save({
      name: `admin-orders-${suffix}`,
      status: 'active',
      admin_phone: '+963955000001',
      order_hours_from: '08:00:00',
      order_hours_to: '14:00:00',
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `admin-orders-${suffix}`,
      price: '10.00',
      sale_unit: 'كيلو',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '5',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: true,
      channel_event: true,
    });
    zone = await createTestDeliveryZone(db, {
      name: `admin-orders-${suffix}`,
      fee: '5.00',
      isActive: true,
    });
    country = await db.getRepository(ShippingCountry).save({
      name: `admin-orders-${suffix}`,
      fee: '12.00',
      isActive: true,
    });
    const period = await db.getRepository(DeliveryPeriod).save({
      name: `admin-orders-${suffix}`,
      startTime: '09:00:00',
      endTime: '12:00:00',
    });
    paymentMethod = await db.getRepository(PaymentMethod).save({
      name: `admin-orders-${suffix}`,
      type: 'cash_on_delivery',
      isActive: true,
    });
    const address = await createTestAddress(db, {
      user_id: customerA.id,
      zone,
      street: 'شارع',
      phone: customerA.phone,
      is_default: true,
    });
    const saveOrder = (values: Partial<Order> = {}) =>
      db.getRepository(Order).save({
        customer_id: customerA.id,
        grandma_id: grandma.id,
        order_type: 'regular',
        is_scheduled: false,
        is_gift: false,
        status: 'pending',
        payment_status: 'unpaid',
        subtotal: '10.00',
        fee_amount: '5.00',
        total_amount: '15.00',
        inventory_held: false,
        ...values,
      });
    const stamp = (order: Order, createdAt: string) =>
      db.query(`UPDATE orders SET created_at = $1 WHERE id = $2`, [
        new Date(createdAt),
        order.id,
      ]);

    detail = await saveOrder({
      payment_method_id: paymentMethod.id,
      address_id: address.id,
      delivery_period_id: period.id,
      delivery_date: '2026-04-10',
      prepare_start_date: '2026-04-09',
      customer_notes: 'ملاحظة الزبون',
      delivery_responsible_note: 'عند الباب',
    });
    boundaryEnd = await saveOrder();
    beforeWindow = await saveOrder();
    afterWindow = await saveOrder();
    eventOrder = await saveOrder({
      order_type: 'event',
      status: 'preparing',
      is_scheduled: true,
    });
    giftOrder = await saveOrder({ is_gift: true, payment_status: 'paid' });
    shippingOrder = await saveOrder({
      order_type: 'shipping',
      customer_id: customerB.id,
    });
    tieLow = await saveOrder({
      customer_id: customerB.id,
      delivery_date: '2026-07-02',
      prepare_start_date: '2026-07-01',
    });
    tieHigh = await saveOrder({
      customer_id: customerB.id,
      delivery_date: '2026-07-02',
      prepare_start_date: '2026-07-01',
    });
    await stamp(detail, '2026-03-01T00:00:00.000Z');
    await stamp(boundaryEnd, '2026-03-01T23:59:59.000Z');
    await stamp(beforeWindow, '2026-02-28T23:59:59.000Z');
    await stamp(afterWindow, '2026-03-02T00:00:00.000Z');
    await stamp(eventOrder, '2026-06-01T00:00:00.000Z');
    await stamp(giftOrder, '2026-06-02T00:00:00.000Z');
    await stamp(shippingOrder, '2026-06-03T00:00:00.000Z');
    await stamp(tieLow, '2026-07-01T00:00:00.000Z');
    await stamp(tieHigh, '2026-07-01T00:00:00.000Z');

    await db.getRepository(OrderItem).save({
      order_id: detail.id,
      product_id: product.id,
      product_name: 'مربى',
      quantity: '2',
      unit_price: '5.00',
    });
    await db.getRepository(OrderStatusHistory).save({
      order_id: detail.id,
      status: 'pending',
      changed_by: customerA.id,
      note: null,
    });
    await db.getRepository(OrderShippingDetail).save({
      order_id: detail.id,
      shipping_country_id: country.id,
      recipient_city: 'عمّان',
      recipient_name: 'هدى',
      recipient_phone: '+962790000000',
      recipient_address: 'شارع',
      preferred_send_date: '2026-12-03',
      shipping_company_name: 'بريد',
      tracking_number: 'TRK-1',
    });
    await db.getRepository(OrderEventDetail).save({
      order_id: detail.id,
      event_type: 'birthday',
      event_date: '2026-12-04',
      event_time: '18:30:00',
      guests_count: 20,
      delivery_zone_id: zone.id,
      event_address: 'قاعة',
      contact_phone: '+963944000000',
    });
    await db.getRepository(OrderGiftDetail).save({
      order_id: detail.id,
      recipient_name: 'سامي',
      recipient_phone: '+963955000002',
      recipient_delivery_zone_id: zone.id,
      recipient_address: 'بيت',
      wrapping_type: 'قماش',
      card_message: 'مبروك',
      sender_name: 'لينا',
      hide_sender: false,
    });
    await db.getRepository(PaymentTransaction).save({
      order_id: detail.id,
      subscription_id: null,
      payment_method_id: paymentMethod.id,
      gateway_reference: `admin-orders-${suffix}`,
      amount: '15.00',
      status: 'succeeded',
      failure_reason: null,
    });
    await db.getRepository(Refund).save({
      order_id: detail.id,
      subscription_id: null,
      amount: '1.00',
      reason: 'جزء',
      recorded_by: viewer.id,
      recorded_at: new Date('2026-03-02T00:00:00.000Z'),
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    try {
      if (grandma?.id) {
        const orders = `(SELECT id FROM orders WHERE grandma_id = $1)`;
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
        await db.query(
          `DELETE FROM order_gift_details WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(
          `DELETE FROM order_event_details WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(
          `DELETE FROM order_shipping_details WHERE order_id IN ${orders}`,
          [grandma.id],
        );
        await db.query(`DELETE FROM orders WHERE grandma_id = $1`, [
          grandma.id,
        ]);
      }
      const userIds = [customerA, customerB, viewer].flatMap(
        (user) => user?.id ?? [],
      );
      if (userIds.length) {
        await db.query(`DELETE FROM addresses WHERE user_id = ANY($1::int[])`, [
          userIds,
        ]);
        await db.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [
          userIds,
        ]);
      }
      if (product?.id) await db.getRepository(Product).delete(product.id);
      if (category?.id) await db.getRepository(Category).delete(category.id);
      if (grandma?.id) await db.getRepository(Grandma).delete(grandma.id);
      if (paymentMethod?.id)
        await db.getRepository(PaymentMethod).delete(paymentMethod.id);
      if (country?.id)
        await db.getRepository(ShippingCountry).delete(country.id);
      if (zone?.id) await db.getRepository(DeliveryZone).delete(zone.id);
      await db.query(`DELETE FROM delivery_periods WHERE name = $1`, [
        `admin-orders-${suffix}`,
      ]);
    } finally {
      await db.destroy();
    }
  });

  it('lists with default pagination, every order type, and an empty match', async () => {
    const page = await adminOrders.list({
      page: 1,
      limit: 20,
      sort: 'created_at_desc',
      grandma_id: grandma.id,
    });
    expect(page.meta).toEqual({ page: 1, limit: 20, total: 9, total_pages: 1 });
    expect(new Set(page.data.map((row) => row.order_type))).toEqual(
      new Set(['regular', 'shipping', 'event']),
    );
    expect(page.data.some((row) => row.is_gift)).toBe(true);
    expect(JSON.stringify(page)).not.toContain(passwordHash);

    const empty = await adminOrders.list({
      page: 1,
      limit: 20,
      sort: 'created_at_desc',
      customer_id: viewer.id,
    });
    expect(empty).toEqual({
      data: [],
      meta: { page: 1, limit: 20, total: 0, total_pages: 0 },
    });
  });

  it('applies each documented filter and inclusive created_at dates', async () => {
    const ids = async (filters: {
      status?: 'preparing';
      payment_status?: 'paid';
      order_type?: 'shipping' | 'event';
      customer_id?: number;
      is_scheduled?: boolean;
      is_gift?: boolean;
      date_from?: string;
      date_to?: string;
    }) => {
      const page = await adminOrders.list({
        page: 1,
        limit: 20,
        sort: 'created_at_desc',
        grandma_id: grandma.id,
        ...filters,
      });
      return page.data.map((row) => row.id).sort();
    };

    expect(await ids({ status: 'preparing' })).toEqual([String(eventOrder.id)]);
    expect(await ids({ payment_status: 'paid' })).toEqual([
      String(giftOrder.id),
    ]);
    expect(await ids({ order_type: 'shipping' })).toEqual([
      String(shippingOrder.id),
    ]);
    expect(await ids({ order_type: 'event' })).toEqual([String(eventOrder.id)]);
    expect(await ids({ customer_id: customerA.id })).not.toContain(
      String(shippingOrder.id),
    );
    expect(await ids({ is_scheduled: true })).toEqual([String(eventOrder.id)]);
    expect(await ids({ is_gift: true })).toEqual([String(giftOrder.id)]);
    expect(await ids({ is_gift: false })).not.toContain(String(giftOrder.id));
    expect(
      await ids({ date_from: '2026-03-01', date_to: '2026-03-01' }),
    ).toEqual([String(detail.id), String(boundaryEnd.id)].sort());
    expect(await ids({ date_from: '2026-03-02' })).not.toContain(
      String(detail.id),
    );
    expect(await ids({ date_to: '2026-02-28' })).toEqual([
      String(beforeWindow.id),
    ]);
  });

  it.each([
    'created_at_desc',
    'created_at_asc',
    'delivery_date',
    'prepare_start_date',
  ] as const)('breaks %s ties with id descending', async (sort) => {
    const page = await adminOrders.list({
      page: 1,
      limit: 10,
      sort,
      customer_id: customerB.id,
    });
    const ties = page.data
      .map((row) => row.id)
      .filter((id) => id === String(tieLow.id) || id === String(tieHigh.id));
    expect(ties).toEqual([String(tieHigh.id), String(tieLow.id)]);
  });

  it('returns another customer order with relations and leaves the customer payload unchanged', async () => {
    const adminBody = await adminOrders.getById(detail.id);
    expect(adminBody).toMatchObject({
      id: String(detail.id),
      customer: { id: String(customerA.id), phone: customerA.phone },
      delivery_responsible_note: 'عند الباب',
      grandma_contact: {
        admin_phone: '+963955000001',
        order_hours_from: '08:00',
        order_hours_to: '14:00',
      },
      address: { delivery_zone: { id: String(zone.id) } },
      shipping: {
        tracking_number: 'TRK-1',
        shipping_country: { id: String(country.id) },
      },
      event: { event_type: 'birthday', event_time: '18:30' },
      gift: { wrapping_type: 'قماش' },
      payment_method: {
        id: String(paymentMethod.id),
        type: 'cash_on_delivery',
      },
      payment_transactions: [
        { gateway_reference: `admin-orders-${suffix}`, amount: 15 },
      ],
      refunds: [{ reason: 'جزء', recorded_by: String(viewer.id) }],
    });
    expect(adminBody.timeline).toEqual([
      expect.objectContaining({
        status: 'pending',
        changed_by: String(customerA.id),
      }),
    ]);
    expect(JSON.stringify(adminBody)).not.toContain(passwordHash);
    expect(JSON.stringify(adminBody)).not.toContain('password_hash');

    await expect(adminOrders.getById(2147483647)).rejects.toMatchObject({
      response: { code: 'NOT_FOUND' },
    });

    const customerBody = await customerOrders.getMyOrder(
      customerA.id,
      detail.id,
    );
    expect(customerBody).not.toHaveProperty('delivery_responsible_note');
    expect(customerBody.id).toBe(String(detail.id));
    for (const payment of customerBody.payment_transactions) {
      expect(payment).not.toHaveProperty('gateway_reference');
    }
    for (const refund of customerBody.refunds) {
      expect(refund).not.toHaveProperty('recorded_by');
    }
    expect(JSON.stringify(customerBody)).not.toContain('عند الباب');
    await expect(
      customerOrders.getMyOrder(customerB.id, detail.id),
    ).rejects.toMatchObject({ response: { code: 'NOT_FOUND' } });
  });
});
