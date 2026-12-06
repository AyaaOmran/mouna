import { ConflictException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Order } from '../orders/entities/order.entity.js';
import { PaymentMethod } from './entities/payment-method.entity.js';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { Refund } from './entities/refund.entity.js';
import { PaymentMethodType } from './enums/payment-method-type.enum.js';

function cents(value: string): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}

function conflict(message: string): ConflictException {
  return new ConflictException({ code: 'CONFLICT', message });
}

@Injectable()
export class OrderRefundService {
  // The caller must lock the parent order before invoking this method.
  async record(
    manager: EntityManager,
    order: Order,
    actorId: number,
    amount: string,
    reason: string,
  ): Promise<Refund> {
    const method = order.payment_method_id
      ? await manager.getRepository(PaymentMethod).findOne({
          where: { id: order.payment_method_id },
        })
      : null;
    const payments = await manager.getRepository(PaymentTransaction).findBy({
      order_id: order.id,
      status: 'succeeded',
    });
    const isCash = method?.type === PaymentMethodType.CashOnDelivery;
    if (isCash && payments.length > 0) {
      throw conflict(
        'لا يمكن تسجيل الاسترداد بسبب تعارض طريقة الدفع مع معاملات الدفع',
      );
    }

    const refunds = manager.getRepository(Refund);
    const previous = await refunds.findBy({ order_id: order.id });
    const captured = isCash
      ? order.payment_status === 'paid' || order.payment_status === 'refunded'
        ? cents(order.total_amount)
        : 0n
      : payments.reduce((sum, payment) => sum + cents(payment.amount), 0n);
    const refunded = previous.reduce((sum, refund) => sum + cents(refund.amount), 0n);
    const requested = cents(amount);
    if (requested <= 0n || requested > captured - refunded) {
      throw conflict('مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي');
    }

    const recorded = await refunds.save(
      refunds.create({
        order_id: order.id,
        subscription_id: null,
        amount,
        reason,
        recorded_by: actorId,
        recorded_at: new Date(),
      }),
    );
    if (
      refunded + requested === captured &&
      order.payment_status !== 'refunded'
    ) {
      order.payment_status = 'refunded';
      await manager.getRepository(Order).save(order);
    }
    return recorded;
  }
}
