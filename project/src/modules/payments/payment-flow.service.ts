import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { NotificationWriter } from '../identity/notification-writer.service.js';
import { OrderPaymentService } from '../orders/order-payment.service.js';
import { SubscriptionActivationService } from '../subscriptions/subscription-activation.service.js';
import { SubscriptionPaymentService } from '../subscriptions/subscription-payment.service.js';
import { PaymentMethod } from './entities/payment-method.entity.js';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { PaymentMethodType } from './enums/payment-method-type.enum.js';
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
    private readonly config: ConfigService,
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

    const { payment, resumed } = await this.dataSource.transaction(async (manager) => {
      const parent = hasOrder
        ? await this.orders.lockForCustomer(manager, input.order_id!, customerId)
        : await this.subscriptions.lockForCustomer(manager, input.subscription_id!, customerId);
      const method = await this.methods.findElectronicForCheckout(manager, input.payment_method_id);
      if (!method) throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'طريقة الدفع الإلكتروني غير متاحة' });
      if (hasOrder) {
        const storedMethod = parent.payment_method_id == null
          ? null
          : await manager.getRepository(PaymentMethod).findOne({ where: { id: parent.payment_method_id } });
        if (storedMethod?.type !== PaymentMethodType.Electronic) {
          throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن دفع هذا الطلب' });
        }
      }
      const amount = hasOrder ? 'total_amount' in parent ? parent.total_amount : '' : 'total_price' in parent ? parent.total_price : '';
      if (cents(amount) === null || cents(amount) === 0n) {
        throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'مبلغ الدفع غير صالح' });
      }
      const repository = manager.getRepository(PaymentTransaction);
      const parentFilter = hasOrder ? { order_id: input.order_id! } : { subscription_id: input.subscription_id! };
      if (await repository.existsBy({ ...parentFilter, status: 'succeeded' })) {
        throw new ConflictException({ code: 'CONFLICT', message: 'توجد عملية دفع قائمة أو مكتملة' });
      }
      const pending = await repository.findOne({
        where: { ...parentFilter, status: 'pending' },
        select: { id: true, payment_method_id: true, amount: true, payment_url: true },
      });
      if (pending) {
        if (pending.payment_url && pending.payment_method_id === method.id && cents(pending.amount) === cents(amount)) {
          return { payment: pending, resumed: true };
        }
        throw new ConflictException({ code: 'CONFLICT', message: 'توجد عملية دفع قيد المعالجة' });
      }
      const payment = await repository.save(repository.create({
        order_id: input.order_id ?? null, subscription_id: input.subscription_id ?? null,
        payment_method_id: method.id, amount, status: 'pending', gateway_reference: null, failure_reason: null,
      }));
      return { payment, resumed: false };
    });

    if (resumed) {
      return { resumed, simulated: false, body: await this.initiationResponse(payment.id, customerId, payment.payment_url, null) };
    }

    let initiation;
    try {
      const configuredReturnUrl = this.config.get<string>('PAYMENT_RETURN_URL');
      const returnUrl = configuredReturnUrl ? new URL(configuredReturnUrl) : undefined;
      returnUrl?.searchParams.set('payment_id', String(payment.id));
      initiation = await this.gateway.initiate({
        transactionId: payment.id,
        amount: payment.amount,
        paymentMethodId: payment.payment_method_id,
        ...(returnUrl && { returnUrl: returnUrl.href }),
      });
    } catch {
      // The provider may have accepted the request; keep the transaction pending for reconciliation.
      throw new ServiceUnavailableException({ code: 'PAYMENT_PROVIDER_UNAVAILABLE', message: 'تعذر بدء الدفع الإلكتروني' });
    }
    const { payment_url: gatewayPaymentUrl, ...action } = initiation.gatewayAction ?? {};
    const url = gatewayPaymentUrl && URL.canParse(gatewayPaymentUrl) ? new URL(gatewayPaymentUrl) : null;
    const paymentUrl = initiation.gatewayReference && url?.protocol === 'https:' && !url.username && !url.password
      ? gatewayPaymentUrl ?? null : null;
    if (initiation.gatewayReference) {
      await this.payments.update({ id: payment.id, status: 'pending' }, {
        gateway_reference: initiation.gatewayReference,
        payment_url: paymentUrl,
      });
    }
    if (gatewayPaymentUrl !== undefined && paymentUrl === null) {
      throw new ServiceUnavailableException({ code: 'PAYMENT_PROVIDER_UNAVAILABLE', message: 'رابط الدفع غير متاح حالياً' });
    }
    const simulated = this.gateway instanceof MockPaymentGateway;
    if (this.gateway instanceof MockPaymentGateway && initiation.gatewayReference) {
      const event = this.gateway.signedSuccess(initiation.gatewayReference);
      await this.webhook(event.rawBody, event.headers);
    }
    return {
      resumed,
      simulated,
      body: await this.initiationResponse(payment.id, customerId, paymentUrl, initiation.gatewayAction ? action : null),
    };
  }

  private async initiationResponse(paymentId: number, customerId: number, url: string | null, action: Record<string, unknown> | null) {
    const transaction = await this.status.getForCustomer(paymentId, customerId);
    const paymentUrl = transaction.status === 'pending' ? url : null;
    return {
      transaction,
      payment_url: paymentUrl,
      gateway_action: paymentUrl ? { ...action, payment_url: paymentUrl } : action,
    };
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
      payment.payment_url = null;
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
