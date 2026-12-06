import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { ProductsService } from '../catalog/products.service.js';
import type { PaymentMethodsService } from '../payments/payment-methods.service.js';
import type { OrderCheckoutService } from './order-checkout.service.js';
import { OrdersService } from './orders.service.js';
import { PaymentMethodType } from '../payments/enums/payment-method-type.enum.js';
import { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import { Refund } from '../payments/entities/refund.entity.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';

describe('OrdersService', () => {
  let service: OrdersService;
  let checkout: { resolveCheckout: ReturnType<typeof vi.fn> };
  let products: {
    loadForCheckout: ReturnType<typeof vi.fn>;
    reserveStockForOrder: ReturnType<typeof vi.fn>;
  };
  let paymentMethods: { findActiveById: ReturnType<typeof vi.fn> };
  let transaction: ReturnType<typeof vi.fn>;

  const preview = {
    order_type: 'regular' as const,
    grandma: { id: '1', name: 'Grandma' },
    is_scheduled: false,
    scheduling_required: false,
    delivery_date: '2026-12-02',
    delivery_period: { id: '2', name: 'Morning', start_time: '09:00', end_time: '12:00' },
    prepare_start_date: null,
    items: [
      {
        product_id: '1',
        name: 'Test',
        quantity: 1,
        unit_price: 10,
        line_total: 10,
      },
    ],
    subtotal: 10,
    fee_amount: 5,
    total_amount: 15,
  };

  beforeEach(() => {
    checkout = {
      resolveCheckout: vi.fn().mockResolvedValue({
        preview,
        stockLines: [{ productId: 1, quantity: 1 }],
        productIds: [1],
        maxLeadTimeDays: 0,
        addressId: 10,
        deliveryDate: '2026-12-02',
        deliveryPeriodId: 2,
        feeAmount: 5,
        isGift: false,
        customerNotes: null,
        shippingDetail: null,
        eventDetail: null,
        giftDetail: null,
        snapshotsByProductId: new Map(),
      }),
    };
    products = {
      loadForCheckout: vi
        .fn()
        .mockResolvedValue([
          {
            id: 1,
            fulfillment_type: 'ready',
            stock: 5,
          },
        ]),
      reserveStockForOrder: vi.fn().mockResolvedValue(undefined),
    };
    paymentMethods = {
      findActiveById: vi.fn().mockResolvedValue({
        id: 4,
        type: PaymentMethodType.CashOnDelivery,
        isActive: true,
      }),
    };
    transaction = vi.fn(async (work) => work({ getRepository: vi.fn() }));
    service = new OrdersService(
      checkout as unknown as OrderCheckoutService,
      products as unknown as ProductsService,
      paymentMethods as unknown as PaymentMethodsService,
      { transaction } as unknown as DataSource,
      { findOne: vi.fn() } as never,
      { reviewsForOrderItems: vi.fn().mockResolvedValue(new Map()) } as never,
    );
  });

  it('returns PRICE_CHANGED without starting a transaction', async () => {
    await expect(
      service.create(1, {
        order_type: 'regular',
        items: [{ product_id: 1, quantity: 1 }],
        address_id: 10,
        payment_method_id: 4,
        expected_total_amount: 99,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction).not.toHaveBeenCalled();
    expect(products.reserveStockForOrder).not.toHaveBeenCalled();
  });

  it('requires electronic payment for shipping orders', async () => {
    checkout.resolveCheckout.mockResolvedValue({
      preview: { ...preview, order_type: 'shipping' },
      stockLines: [{ productId: 1, quantity: 1 }],
      productIds: [1],
      maxLeadTimeDays: 0,
      addressId: null,
      deliveryDate: null,
      deliveryPeriodId: null,
      feeAmount: 5,
      isGift: false,
      customerNotes: null,
      shippingDetail: {
        shipping_country_id: 1,
        shipping_city_id: 2,
        recipient_city: 'City',
        recipient_name: 'Name',
        recipient_phone: '+963911111111',
        recipient_address: 'Street 1',
        preferred_send_date: '2026-12-10',
      },
      eventDetail: null,
      giftDetail: null,
      snapshotsByProductId: new Map(),
    });
    await expect(
      service.create(1, {
        order_type: 'shipping',
        items: [{ product_id: 1, quantity: 1 }],
        payment_method_id: 4,
        expected_total_amount: 15,
        shipping: {
          shipping_country_id: 1,
          shipping_city_id: 2,
          recipient_name: 'Name',
          recipient_phone: '+963911111111',
          recipient_address: 'Street 1',
          preferred_send_date: '2026-12-10',
        },
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ code: 'ELECTRONIC_PAYMENT_REQUIRED' }],
      },
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  const loadedOrderStub = (id: number) =>
    ({
      id,
      customer_id: 1,
      grandma_id: 1,
      order_type: 'regular',
      is_scheduled: false,
      is_gift: false,
      status: 'pending',
      payment_status: 'unpaid',
      payment_method_id: 4,
      address_id: 10,
      delivery_date: '2026-12-02',
      delivery_period_id: 2,
      prepare_start_date: null,
      subtotal: '10.00',
      fee_amount: '5.00',
      total_amount: '15.00',
      customer_notes: null,
      delivery_responsible_note: null,
      cancel_reason: null,
      inventory_held: true,
      created_at: new Date('2026-12-01T10:00:00Z'),
      updated_at: new Date('2026-12-01T10:00:00Z'),
      grandma: { id: 1, name: 'Grandma' },
    }) as Order;

  const emptyReadRepositories = (entity: unknown) => {
    if (entity === PaymentTransaction || entity === Refund) {
      return { find: vi.fn().mockResolvedValue([]) };
    }
    if (entity === OrderItem || entity === OrderStatusHistory) {
      return { find: vi.fn().mockResolvedValue([]), findOne: vi.fn().mockResolvedValue(null) };
    }
    return {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn().mockResolvedValue(null),
    };
  };

  it('sets inventory_held when ready stock lines are reserved', async () => {
    const savedOrders: object[] = [];
    checkout.resolveCheckout.mockResolvedValue({
      preview,
      stockLines: [{ productId: 1, quantity: 1 }],
      productIds: [1],
      maxLeadTimeDays: 0,
      addressId: 10,
      deliveryDate: '2026-12-02',
      deliveryPeriodId: 2,
      feeAmount: 5,
      isGift: false,
      customerNotes: null,
      shippingDetail: null,
      eventDetail: null,
      giftDetail: null,
      snapshotsByProductId: new Map([
        [
          1,
          {
            id: 1,
            fulfillment_type: 'ready',
          },
        ],
      ]),
    });
    transaction.mockImplementation(async (work) =>
      work({
        getRepository: (entity: unknown) => {
          if (entity === Order) {
            return {
              create: (value: object) => value,
              save: async (value: object & { id?: number }) => {
                const order = { ...value, id: 99 };
                savedOrders.push(order);
                return order;
              },
            };
          }
          if (entity === OrderItem || entity === OrderStatusHistory) {
            return {
              create: (value: object) => value,
              save: async (value: object) => value,
            };
          }
          return { create: (value: object) => value, save: async (value: object) => value };
        },
      }),
    );
    const ordersRepoFindOne = vi.fn().mockResolvedValue(loadedOrderStub(99));

    const ordersRepo = { findOne: ordersRepoFindOne };
    const createService = new OrdersService(
      checkout as unknown as OrderCheckoutService,
      products as unknown as ProductsService,
      paymentMethods as unknown as PaymentMethodsService,
      {
        transaction,
        getRepository: vi.fn(emptyReadRepositories),
      } as unknown as DataSource,
      ordersRepo as never,
      { reviewsForOrderItems: vi.fn().mockResolvedValue(new Map()) } as never,
    );

    await createService.create(1, {
      order_type: 'regular',
      items: [{ product_id: 1, quantity: 1 }],
      address_id: 10,
      payment_method_id: 4,
      expected_total_amount: 15,
    });

    expect(savedOrders[0]).toMatchObject({ inventory_held: true });
  });

  it('keeps inventory_held false for made-to-order-only carts', async () => {
    const savedOrders: object[] = [];
    checkout.resolveCheckout.mockResolvedValue({
      preview,
      stockLines: [{ productId: 2, quantity: 1 }],
      productIds: [2],
      maxLeadTimeDays: 3,
      addressId: 10,
      deliveryDate: '2026-12-05',
      deliveryPeriodId: 2,
      feeAmount: 5,
      isGift: false,
      customerNotes: null,
      shippingDetail: null,
      eventDetail: null,
      giftDetail: null,
      snapshotsByProductId: new Map([
        [
          2,
          {
            id: 2,
            fulfillment_type: 'made_to_order',
          },
        ],
      ]),
    });
    transaction.mockImplementation(async (work) =>
      work({
        getRepository: (entity: unknown) => {
          if (entity === Order) {
            return {
              create: (value: object) => value,
              save: async (value: object & { id?: number }) => {
                const order = { ...value, id: 100 };
                savedOrders.push(order);
                return order;
              },
            };
          }
          if (entity === OrderItem || entity === OrderStatusHistory) {
            return {
              create: (value: object) => value,
              save: async (value: object) => value,
            };
          }
          return { create: (value: object) => value, save: async (value: object) => value };
        },
      }),
    );
    const ordersRepo = {
      findOne: vi.fn().mockResolvedValue(loadedOrderStub(100)),
    };
    const createService = new OrdersService(
      checkout as unknown as OrderCheckoutService,
      products as unknown as ProductsService,
      paymentMethods as unknown as PaymentMethodsService,
      {
        transaction,
        getRepository: vi.fn(emptyReadRepositories),
      } as unknown as DataSource,
      ordersRepo as never,
      { reviewsForOrderItems: vi.fn().mockResolvedValue(new Map()) } as never,
    );

    await createService.create(1, {
      order_type: 'regular',
      items: [{ product_id: 2, quantity: 1 }],
      address_id: 10,
      payment_method_id: 4,
      expected_total_amount: 15,
    });

    expect(savedOrders[0]).toMatchObject({ inventory_held: false });
    expect(products.reserveStockForOrder).toHaveBeenCalled();
  });
});
