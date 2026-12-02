import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Order } from '../orders/entities/order.entity.js';
import { PaymentMethod } from './entities/payment-method.entity.js';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { Refund } from './entities/refund.entity.js';
import { PaymentMethodType } from './enums/payment-method-type.enum.js';
import { OrderRefundService } from './order-refund.service.js';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 42,
    customer_id: 11,
    grandma_id: 3,
    order_type: 'regular',
    status: 'confirmed',
    payment_status: 'paid',
    payment_method_id: 4,
    total_amount: '15.00',
    ...overrides,
  } as Order;
}

function tx(
  amount: string,
  status: 'pending' | 'succeeded' | 'failed',
  id = 1,
): PaymentTransaction {
  return { id, order_id: 42, amount, status } as PaymentTransaction;
}

function previousRefund(amount: string, id = 9): Refund {
  return { id, order_id: 42, amount } as Refund;
}

function stage(input: {
  method: { id: number; type: PaymentMethodType } | null;
  payments?: PaymentTransaction[];
  refunds?: Refund[];
  savedId?: number;
}) {
  const payments = {
    findBy: vi.fn().mockResolvedValue(input.payments ?? []),
  };
  const refunds = {
    findBy: vi.fn().mockResolvedValue(input.refunds ?? []),
    create: vi.fn((value: object) => value),
    save: vi.fn(async (value: object) => ({
      id: input.savedId ?? 80,
      ...value,
    })),
  };
  const methods = {
    findOne: vi.fn().mockResolvedValue(input.method),
  };
  const orders = {
    save: vi.fn(async (value: Order) => value),
  };
  const manager = {
    getRepository: vi.fn((entity: { name?: string }) => {
      if (entity === PaymentTransaction) return payments;
      if (entity === Refund) return refunds;
      if (entity === PaymentMethod) return methods;
      if (entity === Order) return orders;
      throw new Error(`Unexpected repository ${entity.name ?? 'unknown'}`);
    }),
  };
  return { manager, payments, refunds, methods, orders };
}

const cash = { id: 4, type: PaymentMethodType.CashOnDelivery };
const electronic = { id: 5, type: PaymentMethodType.Electronic };
const service = new OrderRefundService();

describe('OrderRefundService', () => {
  it('refunds a succeeded electronic payment and leaves paid after a partial', async () => {
    const order = makeOrder({ payment_method_id: 5 });
    const staged = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded')],
    });

    const refund = await service.record(
      staged.manager as never,
      order,
      7,
      '5.00',
      'جزء',
    );

    expect(staged.payments.findBy).toHaveBeenCalledWith({
      order_id: 42,
      status: 'succeeded',
    });
    expect(staged.refunds.save).toHaveBeenCalledWith(
      expect.objectContaining({
        order_id: 42,
        subscription_id: null,
        amount: '5.00',
        reason: 'جزء',
        recorded_by: 7,
      }),
    );
    expect(order.payment_status).toBe('paid');
    expect(order.status).toBe('confirmed');
    expect(staged.orders.save).not.toHaveBeenCalled();
    expect(refund).toMatchObject({ id: 80, amount: '5.00' });
  });

  it('accumulates partial electronic refunds and marks refunded only when complete', async () => {
    const order = makeOrder({ payment_method_id: 5 });
    const first = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded')],
    });
    await service.record(first.manager as never, order, 7, '10.10', 'جزء 1');
    expect(order.payment_status).toBe('paid');

    const second = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded')],
      refunds: [previousRefund('10.10')],
    });
    await service.record(second.manager as never, order, 7, '4.90', 'جزء 2');
    expect(order.payment_status).toBe('refunded');
    expect(second.orders.save).toHaveBeenCalledWith(order);
  });

  it('ignores pending and failed transactions when summing eligibility', async () => {
    const order = makeOrder({ payment_method_id: 5 });
    const staged = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded')],
    });
    staged.payments.findBy.mockResolvedValue([tx('15.00', 'succeeded')]);

    await service.record(staged.manager as never, order, 7, '15.00', 'كامل');

    expect(staged.payments.findBy).toHaveBeenCalledWith({
      order_id: 42,
      status: 'succeeded',
    });
    expect(order.payment_status).toBe('refunded');
  });

  it('sums multiple succeeded electronic transactions', async () => {
    const order = makeOrder({ payment_method_id: 5, payment_status: 'paid' });
    const staged = stage({
      method: electronic,
      payments: [tx('10.00', 'succeeded', 1), tx('5.50', 'succeeded', 2)],
    });

    await service.record(staged.manager as never, order, 7, '15.50', 'كامل');

    expect(order.payment_status).toBe('refunded');
  });

  it('rejects an amount above the remaining electronic balance', async () => {
    const order = makeOrder({ payment_method_id: 5 });
    const staged = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded')],
      refunds: [previousRefund('10.00')],
    });

    await expect(
      service.record(staged.manager as never, order, 7, '5.01', 'زيادة'),
    ).rejects.toMatchObject({
      response: {
        code: 'CONFLICT',
        message: 'مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي',
      },
    });
    expect(staged.refunds.save).not.toHaveBeenCalled();
    expect(order.payment_status).toBe('paid');
  });

  it('refunds a late succeeded transaction even when payment_status is unpaid', async () => {
    const order = makeOrder({
      status: 'cancelled',
      payment_status: 'unpaid',
      payment_method_id: 5,
    });
    const staged = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded')],
    });

    await service.record(staged.manager as never, order, 7, '15.00', 'متأخر');

    expect(order.status).toBe('cancelled');
    expect(order.payment_status).toBe('refunded');
    expect(staged.orders.save).toHaveBeenCalledTimes(1);
  });

  it('does not reopen a cancelled order when recording a partial refund', async () => {
    const order = makeOrder({
      status: 'cancelled',
      payment_status: 'paid',
      payment_method_id: 5,
    });
    const staged = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded')],
    });

    await service.record(staged.manager as never, order, 7, '3.00', 'جزء');

    expect(order.status).toBe('cancelled');
    expect(order.payment_status).toBe('paid');
    expect(staged.orders.save).not.toHaveBeenCalled();
  });

  it('refunds a paid cash order without changing status on a partial amount', async () => {
    const order = makeOrder();
    const staged = stage({ method: cash });

    await service.record(staged.manager as never, order, 7, '5.00', 'نقدي');

    expect(order.payment_status).toBe('paid');
    expect(order.status).toBe('confirmed');
    expect(staged.orders.save).not.toHaveBeenCalled();
    expect(staged.refunds.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount: '5.00', order_id: 42 }),
    );
  });

  it('marks a cash order refunded only after the full total is recorded', async () => {
    const order = makeOrder();
    const staged = stage({
      method: cash,
      refunds: [previousRefund('10.00')],
    });

    await service.record(staged.manager as never, order, 7, '5.00', 'باقي');

    expect(order.payment_status).toBe('refunded');
    expect(staged.orders.save).toHaveBeenCalledWith(order);
  });

  it('rejects an unpaid cash order', async () => {
    const order = makeOrder({ payment_status: 'unpaid' });
    const staged = stage({ method: cash });

    await expect(
      service.record(staged.manager as never, order, 7, '5.00', 'نقدي'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(staged.refunds.save).not.toHaveBeenCalled();
  });

  it('fails closed when a cash order also has succeeded electronic transactions', async () => {
    const order = makeOrder();
    const staged = stage({
      method: cash,
      payments: [tx('15.00', 'succeeded')],
    });

    await expect(
      service.record(staged.manager as never, order, 7, '5.00', 'تعارض'),
    ).rejects.toMatchObject({
      response: {
        code: 'CONFLICT',
        message: 'لا يمكن تسجيل الاسترداد بسبب تعارض طريقة الدفع مع معاملات الدفع',
      },
    });
    expect(staged.refunds.save).not.toHaveBeenCalled();
    expect(order.payment_status).toBe('paid');
  });

  it('counts existing refunds toward the remaining cash balance', async () => {
    const order = makeOrder();
    const staged = stage({
      method: cash,
      refunds: [previousRefund('14.99')],
    });

    await expect(
      service.record(staged.manager as never, order, 7, '0.02', 'زيادة'),
    ).rejects.toMatchObject({
      response: { code: 'CONFLICT' },
    });
    expect(staged.refunds.save).not.toHaveBeenCalled();
  });

  it('allows a further refund after refunded when extra succeeded capture exists', async () => {
    const order = makeOrder({
      payment_status: 'refunded',
      payment_method_id: 5,
    });
    const staged = stage({
      method: electronic,
      payments: [tx('15.00', 'succeeded', 1), tx('4.00', 'succeeded', 2)],
      refunds: [previousRefund('15.00')],
    });

    await service.record(staged.manager as never, order, 7, '4.00', 'لاحق');

    expect(order.payment_status).toBe('refunded');
    expect(staged.orders.save).not.toHaveBeenCalled();
    expect(staged.refunds.save).toHaveBeenCalledTimes(1);
  });

  it('compares refund amounts in integer cents rather than floating point', async () => {
    const order = makeOrder({ payment_method_id: 5, total_amount: '0.30' });
    const staged = stage({
      method: electronic,
      payments: [tx('0.10', 'succeeded', 1), tx('0.20', 'succeeded', 2)],
    });

    await service.record(staged.manager as never, order, 7, '0.30', 'سنت');

    expect(order.payment_status).toBe('refunded');
  });
});
