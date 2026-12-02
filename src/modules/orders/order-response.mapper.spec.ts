import { describe, expect, it } from 'vitest';
import { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import { Refund } from '../payments/entities/refund.entity.js';
import {
  toCustomerPaymentTransactionResponse,
  toCustomerRefundResponse,
} from './order-response.mapper.js';

describe('customer payment and refund mappers', () => {
  it('maps payment transactions without gateway_reference', () => {
    const transaction = {
      id: 70,
      order_id: 42,
      subscription_id: null,
      payment_method_id: 4,
      gateway_reference: 'gw-secret',
      amount: '15.00',
      status: 'succeeded',
      failure_reason: null,
      created_at: new Date('2026-12-01T11:00:00Z'),
      updated_at: new Date('2026-12-01T11:00:00Z'),
    } as PaymentTransaction;

    const result = toCustomerPaymentTransactionResponse(transaction);

    expect(result).toEqual({
      id: '70',
      order_id: '42',
      subscription_id: null,
      payment_method_id: '4',
      amount: 15,
      status: 'succeeded',
      failure_reason: null,
      created_at: '2026-12-01T11:00:00.000Z',
      updated_at: '2026-12-01T11:00:00.000Z',
    });
    expect(result).not.toHaveProperty('gateway_reference');
  });

  it('maps refunds without recorded_by', () => {
    const refund = {
      id: 80,
      order_id: 42,
      subscription_id: null,
      amount: '1.00',
      reason: 'جزء',
      recorded_by: 3,
      recorded_at: new Date('2026-12-01T12:00:00Z'),
    } as Refund;

    const result = toCustomerRefundResponse(refund);

    expect(result).toEqual({
      id: '80',
      order_id: '42',
      subscription_id: null,
      amount: 1,
      reason: 'جزء',
      recorded_at: '2026-12-01T12:00:00.000Z',
    });
    expect(result).not.toHaveProperty('recorded_by');
  });
});