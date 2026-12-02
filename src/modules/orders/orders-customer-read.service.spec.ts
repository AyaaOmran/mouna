import { NotFoundException } from '@nestjs/common';
import { In } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { OrderCheckoutService } from './order-checkout.service.js';
import type { ProductsService } from '../catalog/products.service.js';
import type { PaymentMethodsService } from '../payments/payment-methods.service.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';
import { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import { Refund } from '../payments/entities/refund.entity.js';
import { OrdersService } from './orders.service.js';
import { ORDER_LIST_STATUS_GROUPS } from './order-status-group.js';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 42,
    customer_id: 11,
    grandma_id: 3,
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
    grandma: { id: 3, name: 'Grandma A' } as Order['grandma'],
    ...overrides,
  } as Order;
}

describe('OrdersService customer list and detail', () => {
  let service: OrdersService;
  let ordersRepo: {
    findAndCount: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let getRepository: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    ordersRepo = {
      findAndCount: vi.fn().mockResolvedValue([[makeOrder()], 1]),
      findOne: vi.fn(),
    };
    getRepository = vi.fn((entity: unknown) => {
      if (entity === OrderItem) {
        return {
          find: vi.fn().mockResolvedValue([
            {
              id: 1,
              order_id: 42,
              product_id: 9,
              product_name: 'Jam',
              quantity: '1',
              unit_price: '10.00',
            },
          ]),
        };
      }
      if (entity === OrderStatusHistory) {
        return {
          find: vi.fn().mockResolvedValue([
            {
              id: 5,
              order_id: 42,
              status: 'pending',
              changed_by: 11,
              changed_at: new Date('2026-12-01T10:00:00Z'),
              note: null,
            },
          ]),
        };
      }
      if (entity === PaymentTransaction) {
        return {
          find: vi.fn().mockResolvedValue([
            {
              id: 70,
              order_id: 42,
              subscription_id: null,
              payment_method_id: 4,
              gateway_reference: 'gw-70',
              amount: '15.00',
              status: 'succeeded',
              failure_reason: null,
              created_at: new Date('2026-12-01T11:00:00Z'),
              updated_at: new Date('2026-12-01T11:00:00Z'),
            },
          ]),
        };
      }
      if (entity === Refund) {
        return {
          find: vi.fn().mockResolvedValue([
            {
              id: 80,
              order_id: 42,
              subscription_id: null,
              amount: '1.00',
              reason: 'جزء',
              recorded_by: 3,
              recorded_at: new Date('2026-12-01T12:00:00Z'),
            },
          ]),
        };
      }
      return {
        find: vi.fn().mockResolvedValue([]),
        findOne: vi.fn().mockResolvedValue(null),
      };
    });
    service = new OrdersService(
      {} as OrderCheckoutService,
      {} as ProductsService,
      {} as PaymentMethodsService,
      { getRepository } as unknown as DataSource,
      ordersRepo as never,
      { reviewsForOrderItems: vi.fn().mockResolvedValue(new Map()) } as never,
    );
  });

  it('lists with default pagination and customer filter ordered newest first', async () => {
    const result = await service.listMyOrders(11, { status_group: 'all', page: 1, limit: 20 });

    expect(ordersRepo.findAndCount).toHaveBeenCalledWith({
      where: { customer_id: 11 },
      relations: { grandma: true },
      order: { created_at: 'DESC', id: 'DESC' },
      skip: 0,
      take: 20,
    });
    expect(result.meta).toEqual({ page: 1, limit: 20, total: 1, total_pages: 1 });
    expect(result.data[0]).toMatchObject({
      id: '42',
      status: 'pending',
      total_amount: 15,
      grandma: { id: '3', name: 'Grandma A' },
    });
    expect(result.data[0]).not.toHaveProperty('customer');
  });

  it('returns an empty page when page is beyond total_pages', async () => {
    const result = await service.listMyOrders(11, { status_group: 'all', page: 3, limit: 20 });

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({ page: 3, limit: 20, total: 1, total_pages: 1 });
  });

  it.each([
    ['all', {}],
    [
      'in_progress',
      {
        status: In([
          'pending',
          'confirmed',
          'preparing',
          'ready',
          'out_for_delivery',
        ]),
      },
    ],
    ['completed', { status: 'delivered' }],
    ['cancelled_or_rejected', { status: 'cancelled' }],
  ] as const)('filters status_group %s', async (status_group, statusWhere) => {
    await service.listMyOrders(7, { status_group, page: 2, limit: 10 });

    expect(ordersRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { customer_id: 7, ...statusWhere },
        skip: 10,
        take: 10,
      }),
    );
  });

  it('documents every swagger status group value', () => {
    expect(ORDER_LIST_STATUS_GROUPS).toEqual([
      'all',
      'in_progress',
      'completed',
      'cancelled_or_rejected',
    ]);
  });

  it('returns the customer order detail shape from the loader', async () => {
    ordersRepo.findOne.mockResolvedValue(makeOrder({ status: 'confirmed', payment_method_id: null }));
    const result = await service.getMyOrder(11, 42);

    expect(ordersRepo.findOne).toHaveBeenCalledWith({
      where: { id: 42, customer_id: 11 },
      relations: { grandma: true },
    });
    expect(result).toMatchObject({
      id: '42',
      status: 'confirmed',
      items: [
        expect.objectContaining({
          product_name: 'Jam',
          can_review: false,
          review: null,
        }),
      ],
      can_cancel: false,
      cancel_deadline: null,
      payment_transactions: [
        expect.objectContaining({
          id: '70',
          order_id: '42',
          amount: 15,
          status: 'succeeded',
        }),
      ],
      refunds: [
        expect.objectContaining({
          id: '80',
          order_id: '42',
          amount: 1,
          reason: 'جزء',
        }),
      ],
      timeline: [
        expect.objectContaining({ status: 'pending', changed_by: '11' }),
      ],
    });
    expect(result).not.toHaveProperty('delivery_responsible_note');
    for (const payment of result.payment_transactions) {
      expect(payment).not.toHaveProperty('gateway_reference');
    }
    for (const refund of result.refunds) {
      expect(refund).not.toHaveProperty('recorded_by');
    }
  });

  it('returns 404 when the order is missing or belongs to another customer', async () => {
    ordersRepo.findOne.mockResolvedValue(null);

    await expect(service.getMyOrder(11, 99)).rejects.toMatchObject({
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
    await expect(service.getMyOrder(11, 99)).rejects.toBeInstanceOf(NotFoundException);
  });
});
