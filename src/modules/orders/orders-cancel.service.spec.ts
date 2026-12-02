import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';
import type { ProductsService } from '../catalog/products.service.js';
import type { PaymentMethodsService } from '../payments/payment-methods.service.js';
import type { OrderCheckoutService } from './order-checkout.service.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';
import { OrdersService } from './orders.service.js';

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

describe('OrdersService.cancelMyOrder', () => {
  let service: OrdersService;
  let products: { restoreStockForOrder: ReturnType<typeof vi.fn> };
  let ordersRepo: { findOne: ReturnType<typeof vi.fn> };
  let transaction: ReturnType<typeof vi.fn>;
  let lockedOrder: Order | null;
  let orderSave: ReturnType<typeof vi.fn>;
  let historySave: ReturnType<typeof vi.fn>;
  let itemFind: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    lockedOrder = makeOrder();
    orderSave = vi.fn(async (entity: Order) => entity);
    historySave = vi.fn(async (entity: unknown) => entity);
    itemFind = vi.fn().mockResolvedValue([
      {
        id: 1,
        order_id: 42,
        product_id: 9,
        product_name: 'Jam',
        quantity: '2',
        unit_price: '10.00',
      },
    ]);
    products = {
      restoreStockForOrder: vi.fn().mockResolvedValue(undefined),
    };
    ordersRepo = {
      findOne: vi.fn(),
    };
    transaction = vi.fn(async (work: (manager: EntityManager) => Promise<void>) => {
      const manager = {
        getRepository: vi.fn((entity: unknown) => {
          if (entity === Order) {
            return {
              findOne: vi.fn(async (opts: { where: { id: number; customer_id: number } }) => {
                if (
                  lockedOrder &&
                  lockedOrder.id === opts.where.id &&
                  lockedOrder.customer_id === opts.where.customer_id
                ) {
                  return lockedOrder;
                }
                return null;
              }),
              save: orderSave,
            };
          }
          if (entity === OrderItem) {
            return { find: itemFind };
          }
          if (entity === OrderStatusHistory) {
            return {
              create: vi.fn((row: unknown) => row),
              save: historySave,
            };
          }
          return {};
        }),
      } as unknown as EntityManager;
      await work(manager);
    });
    service = new OrdersService(
      {} as OrderCheckoutService,
      products as unknown as ProductsService,
      {} as PaymentMethodsService,
      { transaction, getRepository: vi.fn() } as unknown as DataSource,
      ordersRepo as never,
      { reviewsForOrderItems: vi.fn().mockResolvedValue(new Map()) } as never,
    );
    ordersRepo.findOne.mockResolvedValue(
      makeOrder({ status: 'cancelled', inventory_held: false, cancel_reason: 'سبب' }),
    );
    vi.spyOn(service, 'getMyOrder').mockResolvedValue({
      id: '42',
      status: 'cancelled',
      can_cancel: false,
    } as never);
  });

  it('cancels a pending order, restores stock, and clears inventory_held', async () => {
    await service.cancelMyOrder(11, 42, { reason: 'غيّرت رأيي' });

    expect(products.restoreStockForOrder).toHaveBeenCalledWith(
      expect.anything(),
      [{ productId: 9, quantity: 2 }],
    );
    expect(orderSave).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'cancelled',
        inventory_held: false,
        cancel_reason: 'غيّرت رأيي',
      }),
    );
    expect(historySave).toHaveBeenCalledWith(
      expect.objectContaining({
        order_id: 42,
        status: 'cancelled',
        changed_by: 11,
      }),
    );
    expect(service.getMyOrder).toHaveBeenCalledWith(11, 42);
  });

  it('persists null cancel_reason when the customer omits a reason', async () => {
    await service.cancelMyOrder(11, 42, {});

    expect(orderSave).toHaveBeenCalledWith(
      expect.objectContaining({ cancel_reason: null }),
    );
  });

  it('does not restore stock when inventory_held is already false', async () => {
    lockedOrder = makeOrder({ inventory_held: false });

    await service.cancelMyOrder(11, 42, {});

    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
    expect(orderSave).toHaveBeenCalledWith(
      expect.objectContaining({ inventory_held: false, status: 'cancelled' }),
    );
  });

  it('returns 409 on a second cancellation attempt without restoring stock again', async () => {
    lockedOrder = makeOrder({ status: 'cancelled', inventory_held: false });

    await expect(service.cancelMyOrder(11, 42, {})).rejects.toMatchObject({
      response: {
        code: 'INVALID_STATE_TRANSITION',
        message: 'لا يمكن إلغاء الطلب في هذه الحالة',
      },
    });
    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
    expect(historySave).not.toHaveBeenCalled();
  });

  it('returns 409 when the order is not pending', async () => {
    lockedOrder = makeOrder({ status: 'confirmed' });

    await expect(service.cancelMyOrder(11, 42, {})).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
  });

  it('returns 404 when the order is missing or belongs to another customer', async () => {
    lockedOrder = null;

    await expect(service.cancelMyOrder(11, 99, {})).rejects.toMatchObject({
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
    await expect(service.cancelMyOrder(11, 99, {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rolls back when stock restoration fails', async () => {
    products.restoreStockForOrder.mockRejectedValue(new Error('restore failed'));

    await expect(service.cancelMyOrder(11, 42, {})).rejects.toThrow('restore failed');
    expect(orderSave).not.toHaveBeenCalled();
    expect(historySave).not.toHaveBeenCalled();
  });

  it('rolls back when status history persistence fails', async () => {
    historySave.mockRejectedValue(new Error('history failed'));

    await expect(service.cancelMyOrder(11, 42, {})).rejects.toThrow('history failed');
    expect(products.restoreStockForOrder).toHaveBeenCalled();
    expect(orderSave).toHaveBeenCalled();
  });

  it('locks the order row inside the transaction', async () => {
    const findOne = vi.fn().mockResolvedValue(makeOrder());
    transaction.mockImplementation(async (work) => {
      const manager = {
        getRepository: vi.fn((entity: unknown) => {
          if (entity === Order) {
            return { findOne, save: orderSave };
          }
          if (entity === OrderItem) {
            return { find: itemFind };
          }
          if (entity === OrderStatusHistory) {
            return { create: vi.fn((row: unknown) => row), save: historySave };
          }
          return {};
        }),
      } as unknown as EntityManager;
      await work(manager);
    });

    await service.cancelMyOrder(11, 42, {});

    expect(findOne).toHaveBeenCalledWith({
      where: { id: 42, customer_id: 11 },
      lock: { mode: 'pessimistic_write' },
    });
  });
});
