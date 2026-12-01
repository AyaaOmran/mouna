import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { Refund } from './entities/refund.entity.js';

@Injectable()
export class PaymentStatusService {
  constructor(
    @InjectRepository(PaymentTransaction) private readonly payments: Repository<PaymentTransaction>,
    @InjectRepository(Refund) private readonly refunds: Repository<Refund>,
  ) {}

  async getForCustomer(paymentId: number, customerId: number) {
    const payment = await this.payments.createQueryBuilder('payment')
      .leftJoin('payment.order', 'order')
      .leftJoin('payment.subscription', 'subscription')
      .where('payment.id = :paymentId', { paymentId })
      .andWhere(new Brackets((query) => {
        query.where('order.customer_id = :customerId', { customerId })
          .orWhere('subscription.customer_id = :customerId', { customerId });
      }))
      .getOne();
    if (!payment) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'عملية الدفع غير موجودة' });
    }
    return this.toResponse(payment);
  }

  async listForSubscription(subscriptionId: number) {
    const [payments, refunds] = await Promise.all([
      this.payments.find({ where: { subscription_id: subscriptionId }, order: { id: 'ASC' } }),
      this.refunds.find({ where: { subscription_id: subscriptionId }, order: { id: 'ASC' } }),
    ]);
    return {
      payment_transactions: payments.map((payment) => this.toResponse(payment)),
      refunds: refunds.map(({ id, order_id, subscription_id, amount, reason, recorded_by, recorded_at }) => ({
        id, order_id, subscription_id, amount: Number(amount), reason, recorded_by, recorded_at,
      })),
    };
  }

  private toResponse(payment: PaymentTransaction) {
    return {
      id: payment.id,
      order_id: payment.order_id,
      subscription_id: payment.subscription_id,
      payment_method_id: payment.payment_method_id,
      gateway_reference: payment.gateway_reference,
      amount: Number(payment.amount),
      status: payment.status,
      failure_reason: payment.failure_reason,
      created_at: payment.created_at,
      updated_at: payment.updated_at,
    };
  }
}
