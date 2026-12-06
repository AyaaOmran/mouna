import path from 'node:path';
import { readdirSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { DeliveryPeriod } from '../project/src/modules/delivery/entities/delivery-period.entity.js';
import { DeliverySetting } from '../project/src/modules/delivery/entities/delivery-setting.entity.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { ShippingCity } from '../project/src/modules/delivery/entities/shipping-city.entity.js';
import { ShippingCountry } from '../project/src/modules/delivery/entities/shipping-country.entity.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import { PaymentMethod } from '../project/src/modules/payments/entities/payment-method.entity.js';
import { PaymentTransaction } from '../project/src/modules/payments/entities/payment-transaction.entity.js';
import { Refund } from '../project/src/modules/payments/entities/refund.entity.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { Subscription } from '../project/src/modules/subscriptions/entities/subscription.entity.js';
import { Order } from '../project/src/modules/orders/entities/order.entity.js';
import { OrderEventDetail } from '../project/src/modules/orders/entities/order-event-detail.entity.js';
import { OrderGiftDetail } from '../project/src/modules/orders/entities/order-gift-detail.entity.js';
import { OrderItem } from '../project/src/modules/orders/entities/order-item.entity.js';
import { OrderShippingDetail } from '../project/src/modules/orders/entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from '../project/src/modules/orders/entities/order-status-history.entity.js';
import { OrderCheckoutService } from '../project/src/modules/orders/order-checkout.service.js';
import { OrdersService } from '../project/src/modules/orders/orders.service.js';
import { ProductsService } from '../project/src/modules/catalog/products.service.js';
import { AddressesService } from '../project/src/modules/identity/addresses/addresses.service.js';
import { DeliveryReferenceService } from '../project/src/modules/delivery/delivery-reference.service.js';
import { DeliveryAvailabilityService } from '../project/src/modules/delivery/delivery-availability.service.js';
import { ProductLeadTimeResolver } from '../project/src/modules/delivery/product-lead-time.resolver.js';
import { PaymentMethodsService } from '../project/src/modules/payments/payment-methods.service.js';
import { uniqueTestPhone } from './helpers/unique-phone.js';

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

const describeDatabase = configured ? describe : describe.skip;

function migrationFileExists(fragment: string): boolean {
  const directory = path.resolve(process.cwd(), 'src/database/migrations');
  return readdirSync(directory).some((name) => name.includes(fragment));
}

describeDatabase('Orders checkout integration', () => {
  let db: DataSource;
  let customer: User;
  let address: Address;
  let product: Product;
  let cashMethod: PaymentMethod;
  let ordersService: OrdersService;
  let productsService: ProductsService;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [
        User,
        Address,
        City,
        DeliveryZone,
        DeliveryPeriod,
        DeliverySetting,
        ShippingCountry,
        ShippingCity,
        PaymentMethod,
        Category,
        Season,
        Grandma,
        VoiceMessage,
        Product,
        Box,
        Order,
        OrderItem,
        OrderShippingDetail,
        OrderEventDetail,
        OrderGiftDetail,
        OrderStatusHistory,
        SubscriptionPlan,
        Subscription,
        PaymentTransaction,
        Refund,
      ],
    });
    await db.initialize();

    const hasPeriods = await db.getRepository(DeliveryPeriod).exists();
    if (!hasPeriods) {
      await db.getRepository(DeliveryPeriod).save([
        {
          name: `checkout-morning-${Date.now()}`,
          startTime: '00:00:00',
          endTime: '12:00:00',
        },
        {
          name: `checkout-afternoon-${Date.now()}`,
          startTime: '12:00:00',
          endTime: '23:59:59',
        },
      ]);
    }

    const category = await db.getRepository(Category).save({
      name: `checkout-cat-${Date.now()}`,
      status: 'active',
      allows_shipping: true,
    });
    const grandma = await db.getRepository(Grandma).save({
      name: `checkout-grandma-${Date.now()}`,
      status: 'active',
    });
    const zone = await createTestDeliveryZone(db, {
      name: `checkout-zone-${Date.now()}`,
      fee: '7.50',
      isActive: true,
    });
    customer = await db.getRepository(User).save({
      first_name: 'Order',
      last_name: 'Customer',
      phone: uniqueTestPhone(),
      password_hash: 'hash',
      role: UserRole.Customer,
      status: UserStatus.Active,
    });
    address = await createTestAddress(db, {
      user_id: customer.id,
      zone,
      city: 'Damascus',
      street: 'Street',
      phone: customer.phone,
      is_default: true,
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      name: `checkout-product-${Date.now()}`,
      price: '20.00',
      sale_unit: 'kg',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '2',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });
    cashMethod = await db.getRepository(PaymentMethod).save({
      name: `cash-${Date.now()}`,
      type: 'cash_on_delivery',
      isActive: true,
    });

    const productRepo = db.getRepository(Product);
    const categoryService = {
      findForProduct: async () => category,
    };
    const grandmasService = {
      activeVoiceBelongsToGrandma: async () => false,
    };
    const seasonsService = { status: () => 'active' };
    const storeDate = { today: () => '2026-01-01' };
    productsService = new ProductsService(
      productRepo,
      db,
      categoryService as never,
      grandmasService as never,
      seasonsService as never,
      storeDate as never,
    );

    const checkout = new OrderCheckoutService(
      productsService,
      new AddressesService(db),
      new DeliveryReferenceService(
        db.getRepository(City),
        db.getRepository(DeliveryZone),
        db.getRepository(ShippingCountry),
        db.getRepository(ShippingCity),
        db.getRepository(DeliveryPeriod),
      ),
      new DeliveryAvailabilityService(
        db.getRepository(DeliveryPeriod),
        db.getRepository(DeliverySetting),
        new ProductLeadTimeResolver(productRepo),
      ),
    );

    ordersService = new OrdersService(
      checkout,
      productsService,
      new PaymentMethodsService(db.getRepository(PaymentMethod)),
      db,
      db.getRepository(Order),
      { reviewsForOrderItems: async () => new Map() } as never,
    );
  });

  beforeEach(async () => {
    if (!db?.isInitialized || !customer?.id) {
      return;
    }
    await db.query(
      `DELETE FROM order_status_histories WHERE order_id IN (SELECT id FROM orders WHERE customer_id = $1)`,
      [customer.id],
    );
    await db.query(
      `DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id = $1)`,
      [customer.id],
    );
    await db.query(`DELETE FROM orders WHERE customer_id = $1`, [customer.id]);
    if (product?.id) {
      await db.getRepository(Product).update({ id: product.id }, { stock: '2' });
    }
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      await db.destroy();
    }
  });

  it('rejects made-to-order preview without scheduling fields', async () => {
    const madeToOrder = await db.getRepository(Product).save({
      grandma_id: product.grandma_id,
      category_id: product.category_id,
      name: `mto-no-schedule-${Date.now()}`,
      price: '30.00',
      sale_unit: 'kg',
      status: 'active',
      fulfillment_type: 'made_to_order',
      lead_time_days: 2,
      stock: null,
      allow_scheduling: true,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });

    try {
      await expect(
        ordersService.preview(customer.id, {
          order_type: 'regular',
          items: [{ product_id: madeToOrder.id, quantity: 1 }],
          address_id: address.id,
        }),
      ).rejects.toMatchObject({
        response: {
          code: 'ORDER_VALIDATION_FAILED',
          details: [{ field: 'delivery_date', code: 'SCHEDULING_REQUIRED' }],
        },
      });
    } finally {
      await db.getRepository(Product).delete(madeToOrder.id);
    }
  });

  it('rejects made-to-order create without scheduling fields', async () => {
    const madeToOrder = await db.getRepository(Product).save({
      grandma_id: product.grandma_id,
      category_id: product.category_id,
      name: `mto-no-schedule-create-${Date.now()}`,
      price: '30.00',
      sale_unit: 'kg',
      status: 'active',
      fulfillment_type: 'made_to_order',
      lead_time_days: 2,
      stock: null,
      allow_scheduling: true,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });

    try {
      await expect(
        ordersService.create(customer.id, {
          order_type: 'regular',
          items: [{ product_id: madeToOrder.id, quantity: 1 }],
          address_id: address.id,
          payment_method_id: cashMethod.id,
          expected_total_amount: 1,
        }),
      ).rejects.toMatchObject({
        response: {
          code: 'ORDER_VALIDATION_FAILED',
          details: [{ field: 'delivery_date', code: 'SCHEDULING_REQUIRED' }],
        },
      });
    } finally {
      await db.getRepository(Product).delete(madeToOrder.id);
    }
  });

  it('previews and creates made-to-order order when scheduling is supplied', async () => {
    const madeToOrder = await db.getRepository(Product).save({
      grandma_id: product.grandma_id,
      category_id: product.category_id,
      name: `mto-scheduled-${Date.now()}`,
      price: '35.00',
      sale_unit: 'kg',
      status: 'active',
      fulfillment_type: 'made_to_order',
      lead_time_days: 2,
      stock: null,
      allow_scheduling: true,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });

    const availability = new DeliveryAvailabilityService(
      db.getRepository(DeliveryPeriod),
      db.getRepository(DeliverySetting),
      new ProductLeadTimeResolver(db.getRepository(Product)),
    );
    const slot = await availability.getAvailabilityForMaxLeadTime(2, {
      product_ids: [String(madeToOrder.id)],
    });
    if (!slot.earliest) {
      await db.getRepository(Product).delete(madeToOrder.id);
      throw new Error('no deliverable slot for made-to-order integration test');
    }

    const schedule = {
      delivery_date: slot.earliest.date,
      delivery_period_id: Number(slot.earliest.delivery_period.id),
    };

    let createdOrderId: number | undefined;

    try {
      const preview = await ordersService.preview(customer.id, {
        order_type: 'regular',
        items: [{ product_id: madeToOrder.id, quantity: 1 }],
        address_id: address.id,
        ...schedule,
      });

      expect(preview.scheduling_required).toBe(true);
      expect(preview.is_scheduled).toBe(true);
      expect(preview.delivery_date).toBe(schedule.delivery_date);

      const created = await ordersService.create(customer.id, {
        order_type: 'regular',
        items: [{ product_id: madeToOrder.id, quantity: 1 }],
        address_id: address.id,
        ...schedule,
        payment_method_id: cashMethod.id,
        expected_total_amount: preview.total_amount,
      });

      createdOrderId = Number(created.body.id);

      expect(created.body.is_scheduled).toBe(true);
      expect(created.body.delivery_date).toBe(schedule.delivery_date);

      const orderRow = await db.getRepository(Order).findOneBy({
        id: createdOrderId,
      });
      expect(orderRow?.inventory_held).toBe(false);
    } finally {
      if (createdOrderId !== undefined) {
        await db.query(`DELETE FROM order_status_histories WHERE order_id = $1`, [
          createdOrderId,
        ]);
        await db.query(`DELETE FROM order_items WHERE order_id = $1`, [createdOrderId]);
        await db.query(`DELETE FROM orders WHERE id = $1`, [createdOrderId]);
      }
      await db.getRepository(Product).delete(madeToOrder.id);
    }
  });

  it('creates order rows and reserves stock atomically', async () => {
    const preview = await ordersService.preview(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
    });

    const created = await ordersService.create(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
      payment_method_id: cashMethod.id,
      expected_total_amount: preview.total_amount,
    });

    expect(created.body.status).toBe('pending');
    expect(created.body.items[0]?.product_name).toBe(product.name);
    expect(created.body.timeline).toHaveLength(1);

    const orderRow = await db.getRepository(Order).findOneBy({
      id: Number(created.body.id),
    });
    expect(orderRow?.inventory_held).toBe(true);

    const stockAfter = await db.getRepository(Product).findOneBy({ id: product.id });
    expect(Number(stockAfter?.stock)).toBe(1);
  });

  it('fails concurrent last-unit reservation with OUT_OF_STOCK', async () => {
    const oneUnit = await db.getRepository(Product).save({
      grandma_id: product.grandma_id,
      category_id: product.category_id,
      name: `last-unit-${Date.now()}`,
      price: '5.00',
      sale_unit: 'kg',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '1',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });

    const preview = await ordersService.preview(customer.id, {
      order_type: 'regular',
      items: [{ product_id: oneUnit.id, quantity: 1 }],
      address_id: address.id,
    });

    const body = {
      order_type: 'regular' as const,
      items: [{ product_id: oneUnit.id, quantity: 1 }],
      address_id: address.id,
      payment_method_id: cashMethod.id,
      expected_total_amount: preview.total_amount,
    };

    const [first, second] = await Promise.allSettled([
      ordersService.create(customer.id, body),
      ordersService.create(customer.id, body),
    ]);

    const statuses = [first, second].map((result) =>
      result.status === 'fulfilled' ? 'fulfilled' : result.reason?.response?.code,
    );
    expect(statuses.filter((value) => value === 'fulfilled')).toHaveLength(1);
    expect(statuses).toContain('OUT_OF_STOCK');
  });

  it('cancels a pending order and restores stock once', async () => {
    const preview = await ordersService.preview(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
    });

    const created = await ordersService.create(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
      payment_method_id: cashMethod.id,
      expected_total_amount: preview.total_amount,
    });

    const orderId = Number(created.body.id);
    const stockReserved = await db.getRepository(Product).findOneBy({ id: product.id });
    expect(Number(stockReserved?.stock)).toBe(1);

    const cancelled = await ordersService.cancelMyOrder(customer.id, orderId, {
      reason: 'لم أعد بحاجة للطلب',
    });

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.can_cancel).toBe(false);
    expect(cancelled.cancel_reason).toBe('لم أعد بحاجة للطلب');
    expect(cancelled.timeline.map((row) => row.status)).toEqual(['pending', 'cancelled']);

    const orderRow = await db.getRepository(Order).findOneBy({ id: orderId });
    expect(orderRow?.inventory_held).toBe(false);
    expect(orderRow?.status).toBe('cancelled');

    const stockRestored = await db.getRepository(Product).findOneBy({ id: product.id });
    expect(Number(stockRestored?.stock)).toBe(2);
  });

  it('rejects cancelling an already cancelled order without double stock release', async () => {
    const preview = await ordersService.preview(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
    });

    const created = await ordersService.create(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
      payment_method_id: cashMethod.id,
      expected_total_amount: preview.total_amount,
    });

    const orderId = Number(created.body.id);
    await ordersService.cancelMyOrder(customer.id, orderId, {});

    const stockAfterFirst = await db.getRepository(Product).findOneBy({ id: product.id });
    expect(Number(stockAfterFirst?.stock)).toBe(2);

    await expect(
      ordersService.cancelMyOrder(customer.id, orderId, {}),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_STATE_TRANSITION' },
    });

    const stockAfterSecond = await db.getRepository(Product).findOneBy({ id: product.id });
    expect(Number(stockAfterSecond?.stock)).toBe(2);
  });

  it('allows only one concurrent cancellation to succeed', async () => {
    const preview = await ordersService.preview(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
    });

    const created = await ordersService.create(customer.id, {
      order_type: 'regular',
      items: [{ product_id: product.id, quantity: 1 }],
      address_id: address.id,
      payment_method_id: cashMethod.id,
      expected_total_amount: preview.total_amount,
    });

    const orderId = Number(created.body.id);
    const [first, second] = await Promise.allSettled([
      ordersService.cancelMyOrder(customer.id, orderId, { reason: 'أ' }),
      ordersService.cancelMyOrder(customer.id, orderId, { reason: 'ب' }),
    ]);

    const fulfilled = [first, second].filter((result) => result.status === 'fulfilled');
    const rejected = [first, second].filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(
      (rejected[0] as PromiseRejectedResult).reason?.response?.code,
    ).toBe('INVALID_STATE_TRANSITION');

    const stockFinal = await db.getRepository(Product).findOneBy({ id: product.id });
    expect(Number(stockFinal?.stock)).toBe(2);

    const histories = await db.getRepository(OrderStatusHistory).find({
      where: { order_id: orderId, status: 'cancelled' },
    });
    expect(histories).toHaveLength(1);
  });

  it('persists a shipping gift with local recipient fields null on gift detail', async () => {
    const country = await db.getRepository(ShippingCountry).save({
      name: `checkout-country-${Date.now()}`,
      fee: '9.00',
      isActive: true,
    });
    const city = await db.getRepository(ShippingCity).save({
      shippingCountryId: country.id,
      name: `بيروت-${Date.now()}`,
      isActive: true,
    });
    const electronic = await db.getRepository(PaymentMethod).save({
      name: `card-${Date.now()}`,
      type: 'electronic',
      isActive: true,
    });
    const shippingProduct = await db.getRepository(Product).save({
      grandma_id: product.grandma_id,
      category_id: product.category_id,
      name: `shipping-gift-${Date.now()}`,
      price: '11.00',
      sale_unit: 'kg',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '3',
      allow_scheduling: false,
      channel_regular: false,
      channel_shipping: true,
      channel_event: false,
    });

    const shipping = {
      shipping_country_id: country.id,
      shipping_city_id: city.id,
      recipient_name: 'ليلى',
      recipient_phone: '+96171111111',
      recipient_address: 'حي الأشرفية',
      preferred_send_date: '2026-06-01',
    };

    const preview = await ordersService.preview(customer.id, {
      order_type: 'shipping',
      is_gift: true,
      items: [{ product_id: shippingProduct.id, quantity: 1 }],
      shipping,
      gift: { wrapping_type: 'كلاسيك', hide_sender: true, sender_name: 'سامي' },
    });

    expect(preview.fee_amount).toBe(9);
    expect(preview.total_amount).toBe(20);

    const created = await ordersService.create(customer.id, {
      order_type: 'shipping',
      is_gift: true,
      items: [{ product_id: shippingProduct.id, quantity: 1 }],
      shipping,
      gift: { wrapping_type: 'كلاسيك', hide_sender: true, sender_name: 'سامي' },
      payment_method_id: electronic.id,
      expected_total_amount: preview.total_amount,
    });

    expect(created.body.is_gift).toBe(true);
    expect(created.body.shipping).toMatchObject({
      shipping_city_id: String(city.id),
      recipient_city: city.name,
    });
    const orderId = Number(created.body.id);
    const giftRow = await db.getRepository(OrderGiftDetail).findOneBy({ order_id: orderId });
    expect(giftRow).toMatchObject({
      wrapping_type: 'كلاسيك',
      hide_sender: true,
      sender_name: 'سامي',
      recipient_name: null,
      recipient_phone: null,
      recipient_delivery_zone_id: null,
      recipient_address: null,
    });
    const shippingRow = await db.getRepository(OrderShippingDetail).findOneBy({ order_id: orderId });
    expect(shippingRow).toMatchObject({
      recipient_name: 'ليلى',
      recipient_city: city.name,
      shipping_country_id: country.id,
      shipping_city_id: city.id,
    });

    await db.getRepository(Order).delete(orderId);
    await db.getRepository(Product).delete(shippingProduct.id);
    await db.getRepository(PaymentMethod).delete(electronic.id);
    await db.getRepository(ShippingCity).delete(city.id);
    await db.getRepository(ShippingCountry).delete(country.id);
  });

  it('validates shipping_city_id against country and derives recipient_city', async () => {
    const country = await db.getRepository(ShippingCountry).save({
      name: `ship-country-${Date.now()}`,
      fee: '7.50',
      isActive: true,
    });
    const otherCountry = await db.getRepository(ShippingCountry).save({
      name: `other-country-${Date.now()}`,
      fee: '8.00',
      isActive: true,
    });
    const city = await db.getRepository(ShippingCity).save({
      shippingCountryId: country.id,
      name: `مدينة-${Date.now()}`,
      isActive: true,
    });
    const foreignCity = await db.getRepository(ShippingCity).save({
      shippingCountryId: otherCountry.id,
      name: `أجنبية-${Date.now()}`,
      isActive: true,
    });
    const inactiveCity = await db.getRepository(ShippingCity).save({
      shippingCountryId: country.id,
      name: `متوقفة-${Date.now()}`,
      isActive: false,
    });
    const electronic = await db.getRepository(PaymentMethod).save({
      name: `card-city-${Date.now()}`,
      type: 'electronic',
      isActive: true,
    });
    const shippingProduct = await db.getRepository(Product).save({
      grandma_id: product.grandma_id,
      category_id: product.category_id,
      name: `shipping-city-${Date.now()}`,
      price: '10.00',
      sale_unit: 'kg',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '5',
      allow_scheduling: false,
      channel_regular: false,
      channel_shipping: true,
      channel_event: false,
    });

    const baseShipping = {
      shipping_country_id: country.id,
      recipient_name: 'ليلى',
      recipient_phone: '+96171111111',
      recipient_address: 'حي الأشرفية',
      preferred_send_date: '2026-06-01',
    };

    await expect(
      ordersService.preview(customer.id, {
        order_type: 'shipping',
        items: [{ product_id: shippingProduct.id, quantity: 1 }],
        shipping: { ...baseShipping, shipping_city_id: foreignCity.id },
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ code: 'CITY_COUNTRY_MISMATCH' }],
      },
    });

    await expect(
      ordersService.preview(customer.id, {
        order_type: 'shipping',
        items: [{ product_id: shippingProduct.id, quantity: 1 }],
        shipping: { ...baseShipping, shipping_city_id: inactiveCity.id },
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ code: 'SHIPPING_CITY_NOT_FOUND' }],
      },
    });

    await expect(
      ordersService.preview(customer.id, {
        order_type: 'shipping',
        items: [{ product_id: shippingProduct.id, quantity: 1 }],
        shipping: { ...baseShipping, shipping_city_id: 9_999_999 },
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ code: 'SHIPPING_CITY_NOT_FOUND' }],
      },
    });

    const preview = await ordersService.preview(customer.id, {
      order_type: 'shipping',
      items: [{ product_id: shippingProduct.id, quantity: 1 }],
      shipping: { ...baseShipping, shipping_city_id: city.id },
    });
    expect(preview.fee_amount).toBe(7.5);
    expect(preview.total_amount).toBe(17.5);

    const created = await ordersService.create(customer.id, {
      order_type: 'shipping',
      items: [{ product_id: shippingProduct.id, quantity: 1 }],
      shipping: { ...baseShipping, shipping_city_id: city.id },
      payment_method_id: electronic.id,
      expected_total_amount: preview.total_amount,
    });
    expect(created.body.fee_amount).toBe(7.5);
    expect(created.body.total_amount).toBe(17.5);
    expect(created.body.shipping).toMatchObject({
      shipping_city_id: String(city.id),
      recipient_city: city.name,
    });

    const legacyOrder = await db.getRepository(Order).save({
      customer_id: customer.id,
      grandma_id: product.grandma_id,
      order_type: 'shipping',
      is_scheduled: false,
      is_gift: false,
      status: 'pending',
      payment_status: 'unpaid',
      payment_method_id: electronic.id,
      address_id: null,
      delivery_date: null,
      delivery_period_id: null,
      prepare_start_date: null,
      subtotal: '10.00',
      fee_amount: '7.50',
      total_amount: '17.50',
      customer_notes: null,
      delivery_responsible_note: null,
      cancel_reason: null,
      inventory_held: false,
    });
    await db.getRepository(OrderShippingDetail).save({
      order_id: legacyOrder.id,
      shipping_country_id: country.id,
      shipping_city_id: null,
      recipient_city: 'نص قديم',
      recipient_name: 'قديم',
      recipient_phone: '+96170000000',
      recipient_address: 'عنوان قديم',
      preferred_send_date: '2026-01-01',
      shipping_notes: null,
      shipping_company_name: null,
      tracking_number: null,
    });

    const legacyRead = await ordersService.getMyOrder(customer.id, legacyOrder.id);
    expect(legacyRead.shipping).toMatchObject({
      shipping_city_id: null,
      recipient_city: 'نص قديم',
    });

    await db.getRepository(Order).delete([Number(created.body.id), legacyOrder.id]);
    await db.getRepository(Product).delete(shippingProduct.id);
    await db.getRepository(PaymentMethod).delete(electronic.id);
    await db.getRepository(ShippingCity).delete([city.id, foreignCity.id, inactiveCity.id]);
    await db.getRepository(ShippingCountry).delete([country.id, otherCountry.id]);
  });
});

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('A configured test database is required');
}

if (process.env.MONAT_REQUIRE_DB === '1' && !migrationFileExists('1796002000004-CreateOrdersTables')) {
  throw new Error('Orders migration is required for checkout integration tests');
}
