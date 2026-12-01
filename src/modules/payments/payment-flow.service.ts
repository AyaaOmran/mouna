import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { NotificationWriter } from '../identity/notification-writer.service.js';
import { OrderPaymentService } from '../orders/order-payment.service.js';
import { SubscriptionActivationService } from '../subscriptions/subscription-activation.service.js';
import { SubscriptionPaymentService } from '../subscriptions/subscription-payment.service.js';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { PaymentGateway, UnconfiguredPaymentGateway } from './payment-gateway.js';
import { MockPaymentGateway } from './mock-payment-gateway.js';
import { PaymentMethodsService } from './payment-methods.service.js';
import { PaymentStatusService } from './payment-status.service.js';

type CreatePayment = { payment_method_id: number; order_id?: number; subscription_id?: number };

function cents(value: string): bigint | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}

@Injectable()
export class PaymentFlowService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(PaymentTransaction) private readonly payments: Repository<PaymentTransaction>,
    private readonly gateway: PaymentGateway,
    private readonly methods: PaymentMethodsService,
    private readonly status: PaymentStatusService,
    private readonly orders: OrderPaymentService,
    private readonly subscriptions: SubscriptionPaymentService,
    private readonly activation: SubscriptionActivationService,
    private readonly notifications: NotificationWriter,
  ) {}

  async initiate(customerId: number, input: CreatePayment) {
    const hasOrder = input.order_id !== undefined;
    const hasSubscription = input.subscription_id !== undefined;
    if (hasOrder === hasSubscription) {
      throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'يجب تحديد طلب أو اشتراك واحد' });
    }
    if (this.gateway instanceof UnconfiguredPaymentGateway) {
      throw new ServiceUnavailableException({ code: 'PAYMENT_PROVIDER_UNAVAILABLE', message: 'خدمة الدفع الإلكتروني غير متاحة حالياً' });
    }

    const payment = await this.dataSource.transaction(async (manager) => {
      const parent = hasOrder
        ? await this.orders.lockForCustomer(manager, input.order_id!, customerId)
        : await this.subscriptions.lockForCustomer(manager, input.subscription_id!, customerId);
      const method = await this.methods.findElectronicForCheckout(manager, input.payment_method_id);
      if (!method) throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'طريقة الدفع الإلكتروني غير متاحة' });
      const amount = hasOrder ? 'total_amount' in parent ? parent.total_amount : '' : 'total_price' in parent ? parent.total_price : '';
      if (cents(amount) === null || cents(amount) === 0n) {
        throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'مبلغ الدفع غير صالح' });
      }
      const repository = manager.getRepository(PaymentTransaction);
      const parentFilter = hasOrder ? { order_id: input.order_id! } : { subscription_id: input.subscription_id! };
      if (await repository.existsBy({ ...parentFilter, status: In(['pending', 'succeeded']) })) {
        throw new ConflictException({ code: 'CONFLICT', message: 'توجد عملية دفع قائمة أو مكتملة' });
      }
      return repository.save(repository.create({
        order_id: input.order_id ?? null, subscription_id: input.subscription_id ?? null,
        payment_method_id: method.id, amount, status: 'pending', gateway_reference: null, failure_reason: null,
      }));
    });

    let initiation;
    try {
      initiation = await this.gateway.initiate({ transactionId: payment.id, amount: payment.amount, paymentMethodId: payment.payment_method_id });
    } catch {
      // The provider may have accepted the request; keep the transaction pending for reconciliation.
      throw new ServiceUnavailableException({ code: 'PAYMENT_PROVIDER_UNAVAILABLE', message: 'تعذر بدء الدفع الإلكتروني' });
    }
    if (initiation.gatewayReference) {
      await this.payments.update({ id: payment.id, status: 'pending' }, { gateway_reference: initiation.gatewayReference });
    }
    if (this.gateway instanceof MockPaymentGateway && initiation.gatewayReference) {
      const simulated = this.gateway.signedSuccess(initiation.gatewayReference);
      await this.webhook(simulated.rawBody, simulated.headers);
    }
    return { transaction: await this.status.getForCustomer(payment.id, customerId), gateway_action: initiation.gatewayAction };
  }

  async webhook(rawBody: Buffer, headers: Readonly<Record<string, string | string[] | undefined>>): Promise<void> {
    const event = await this.gateway.verifyWebhook(rawBody, headers);
    const reference = await this.payments.findOneBy({ gateway_reference: event.gatewayReference });
    if (!reference) throw new BadRequestException({ code: 'BAD_REQUEST', message: 'عملية الدفع غير معروفة' });
    await this.dataSource.transaction(async (manager) => {
      const order = reference.order_id === null ? null : await this.orders.lock(manager, reference.order_id);
      const subscription = reference.subscription_id === null ? null : await this.subscriptions.lock(manager, reference.subscription_id);
      const repository = manager.getRepository(PaymentTransaction);
      const payment = await repository.findOne({ where: { id: reference.id }, lock: { mode: 'pessimistic_write' } });
      if (!payment || payment.gateway_reference !== event.gatewayReference) {
        throw new BadRequestException({ code: 'BAD_REQUEST', message: 'عملية الدفع غير معروفة' });
      }
      if (event.amount !== undefined && (cents(event.amount) === null || cents(event.amount) !== cents(payment.amount))) {
        throw new BadRequestException({ code: 'BAD_REQUEST', message: 'مبلغ الدفع غير مطابق' });
      }
      if (payment.status === event.status) return;
      if (payment.status !== 'pending') {
        throw new BadRequestException({ code: 'BAD_REQUEST', message: 'لا يمكن تغيير حالة الدفع' });
      }
      if (event.status === 'succeeded') {
        const parentFilter = payment.order_id === null ? { subscription_id: payment.subscription_id! } : { order_id: payment.order_id };
        if (await repository.existsBy({ ...parentFilter, status: 'succeeded' })) {
          throw new ConflictException({ code: 'CONFLICT', message: 'تم دفع هذا الطلب أو الاشتراك مسبقاً' });
        }
      }
      payment.status = event.status;
      payment.failure_reason = event.status === 'failed' ? event.failureReason ?? null : null;
      await repository.save(payment);
      if (event.status === 'succeeded' && order) await this.orders.confirmPaid(manager, order);
      if (event.status === 'succeeded' && subscription) {
        const activated = await this.activation.activatePaid(manager, subscription.id);
        if (activated) await this.notifications.subscriptionActivated(manager, subscription.customer_id, subscription.id);
      }
    });
  }
}
