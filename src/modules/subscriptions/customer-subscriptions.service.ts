import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { StoreDate } from '../../common/store-date.service.js';
import { SubscriptionCheckoutReader } from '../identity/subscription-checkout-reader.service.js';
import { PaymentMethodsService } from '../payments/payment-methods.service.js';
import { PaymentStatusService } from '../payments/payment-status.service.js';
import { toPaymentMethodResponse } from '../payments/payment-method.mapper.js';
import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionExpiryQueue } from './subscription-expiry-queue.service.js';
import { SubscriptionPlansService } from './subscription-plans.service.js';
import { SubscriptionCancellationRequest } from './entities/subscription-cancellation-request.entity.js';
import { SubscriptionDelivery } from './entities/subscription-delivery.entity.js';
import type { SubscriptionStatus } from './entities/subscription.entity.js';

export type CreateSubscriptionInput = {
  plan_id: number;
  address_id: number;
  start_date: string;
  payment_method_id?: number;
};

function cents(value: string): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}

function money(value: bigint): string {
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}

@Injectable()
export class CustomerSubscriptionsService {
  private readonly logger = new Logger(CustomerSubscriptionsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly references: SubscriptionCheckoutReader,
    private readonly paymentMethods: PaymentMethodsService,
    private readonly plans: SubscriptionPlansService,
    private readonly storeDate: StoreDate,
    private readonly deadlines: SubscriptionExpiryQueue,
    private readonly paymentStatus: PaymentStatusService,
  ) {}

  async list(customerId: number, page: number, limit: number, status?: SubscriptionStatus) {
    const query = this.dataSource.getRepository(Subscription).createQueryBuilder('subscription')
      .leftJoinAndSelect('subscription.address', 'address')
      .leftJoinAndSelect('subscription.payment_method', 'paymentMethod')
      .where('subscription.customer_id = :customerId', { customerId });
    if (status) query.andWhere('subscription.status = :status', { status });
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset)) return pageResult([], page, limit, await query.getCount());
    const [subscriptions, total] = await query.orderBy('subscription.id', 'DESC')
      .skip(offset).take(limit).getManyAndCount();
    return pageResult(await Promise.all(subscriptions.map((subscription) => this.view(subscription))), page, limit, total);
  }

  async detail(customerId: number, id: number) {
    const subscription = await this.dataSource.getRepository(Subscription).findOne({
      where: { id, customer_id: customerId },
      relations: { address: true, payment_method: true },
    });
    if (!subscription) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الاشتراك غير موجود' });
    return this.detailView(subscription, false);
  }

  async detailForAdmin(id: number) {
    const subscription = await this.dataSource.getRepository(Subscription).findOne({
      where: { id }, relations: { address: true, payment_method: true },
    });
    if (!subscription) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الاشتراك غير موجود' });
    return this.detailView(subscription, true);
  }

  private async detailView(subscription: Subscription, admin: boolean) {
    const id = subscription.id;
    const [view, deliveries, cancellationRequests, paymentHistory] = await Promise.all([
      this.view(subscription, admin),
      this.dataSource.getRepository(SubscriptionDelivery).find({ where: { subscription_id: id }, order: { id: 'ASC' } }),
      this.dataSource.getRepository(SubscriptionCancellationRequest).find({ where: { subscription_id: id }, order: { id: 'ASC' } }),
      this.paymentStatus.listForSubscription(id),
    ]);
    return {
      ...view,
      ...paymentHistory,
      deliveries_done: deliveries.filter((delivery) => delivery.status === 'delivered').length,
      deliveries_remaining: deliveries.filter((delivery) => delivery.status === 'scheduled' || delivery.status === 'preparing').length,
      deliveries: deliveries.map(({ id: deliveryId, subscription_id, delivery_date, status, updated_at }) => ({
        id: String(deliveryId),
        subscription_id: String(subscription_id),
        delivery_date,
        status,
        updated_at,
      })),
      cancellation_requests: cancellationRequests.map(({ id: requestId, subscription_id, requested_at, reason, status, reviewed_by, reviewed_at }) => ({
        id: String(requestId),
        subscription_id: String(subscription_id),
        requested_at,
        reason,
        status,
        reviewed_by: reviewed_by == null ? null : String(reviewed_by),
        reviewed_at,
      })),
    };
  }

  async view(subscription: Subscription, admin = false) {
    const address = subscription.address;
    return {
      id: String(subscription.id), plan: admin
        ? await this.plans.get(subscription.plan_id, false)
        : await this.plans.getForSubscription(subscription.plan_id),
      customer_id: String(subscription.customer_id),
      address: {
        id: String(address.id), delivery_zone_id: String(address.delivery_zone_id), city: address.city,
        street: address.street, access_details: address.access_details, phone: address.phone,
        is_default: address.is_default, created_at: address.created_at, updated_at: address.updated_at,
        deleted_at: address.deleted_at,
      },
      status: subscription.status, start_date: subscription.start_date, end_date: subscription.end_date,
      payment_method: subscription.payment_method ? toPaymentMethodResponse(subscription.payment_method) : null,
      payment_deadline: subscription.payment_deadline,
      subtotal: Number(subscription.subtotal), fee_amount: Number(subscription.fee_amount),
      total_price: Number(subscription.total_price),
      created_at: subscription.created_at, updated_at: subscription.updated_at,
    };
  }

  async requestCancellation(customerId: number, subscriptionId: number, reason?: string) {
    return this.dataSource.transaction(async (manager) => {
      const subscription = await manager.getRepository(Subscription).findOne({
        where: { id: subscriptionId, customer_id: customerId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!subscription) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'الاشتراك غير موجود' });
      }
      if (subscription.status !== 'active') {
        throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن طلب إلغاء هذا الاشتراك' });
      }
      const requests = manager.getRepository(SubscriptionCancellationRequest);
      if (await requests.existsBy({ subscription_id: subscription.id, status: 'pending' })) {
        throw new ConflictException({ code: 'CONFLICT', message: 'يوجد طلب إلغاء قيد المراجعة' });
      }
      const saved = await requests.save(requests.create({
        subscription_id: subscription.id,
        requested_at: new Date(),
        reason: reason ?? null,
        status: 'pending',
        reviewed_by: null,
        reviewed_at: null,
      }));
      return {
        id: String(saved.id),
        subscription_id: String(saved.subscription_id),
        requested_at: saved.requested_at,
        reason: saved.reason,
        status: saved.status,
        reviewed_by: saved.reviewed_by == null ? null : String(saved.reviewed_by),
        reviewed_at: saved.reviewed_at,
      };
    });
  }

  async create(customerId: number, input: CreateSubscriptionInput) {
    if (input.start_date < this.storeDate.today()) {
      throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'لا يمكن أن يكون تاريخ البدء في الماضي' });
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const plan = await this.plans.findActiveForCheckout(manager, input.plan_id);
      if (!plan) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الخطة غير موجودة أو غير متاحة' });
      const address = await this.references.address(manager, customerId, input.address_id);
      if (!address) throw new NotFoundException({ code: 'NOT_FOUND', message: 'العنوان غير موجود' });
      if (!address.delivery_zone?.isActive) {
        throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'منطقة التوصيل غير متاحة' });
      }
      const paymentMethod = input.payment_method_id === undefined
        ? null
        : await this.paymentMethods.findElectronicForCheckout(manager, input.payment_method_id);
      if (input.payment_method_id !== undefined && !paymentMethod) {
        throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'طريقة الدفع الإلكتروني غير متاحة' });
      }
      const deadlineMinutes = await this.references.deadlineMinutes(manager);
      if (!deadlineMinutes || !Number.isSafeInteger(deadlineMinutes) || deadlineMinutes <= 0) {
        throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'إعدادات مهلة الدفع غير متوفرة' });
      }
      const subtotal = cents(plan.price);
      const fee = cents(address.delivery_zone.fee) * BigInt(plan.deliveries_count);
      const total = subtotal + fee;
      if (total > 9_999_999_999n) {
        throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'القيمة الإجمالية تتجاوز الحد المسموح' });
      }
      const repo = manager.getRepository(Subscription);
      const subscription = await repo.save(repo.create({
        plan_id: plan.id, customer_id: customerId, address_id: address.id,
        status: 'pending_payment', start_date: input.start_date, end_date: null,
        payment_method_id: paymentMethod?.id ?? null,
        payment_deadline: new Date(Date.now() + deadlineMinutes * 60_000),
        subtotal: money(subtotal), fee_amount: money(fee), total_price: money(total),
      }));
      return { subscription, address, paymentMethod };
    });

    try {
      await Promise.race([
        this.deadlines.schedule(result.subscription.id, result.subscription.payment_deadline!),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Expiry scheduling timed out')), 2000)),
      ]);
    } catch (error) {
      this.logger.warn(`Expiry scheduling deferred to sweep for subscription ${result.subscription.id}: ${String(error)}`);
    }

    const { subscription, address, paymentMethod } = result;
    return {
      id: String(subscription.id), plan: await this.plans.getForSubscription(subscription.plan_id),
      customer_id: String(subscription.customer_id),
      address: {
        id: String(address.id), delivery_zone_id: String(address.delivery_zone_id), city: address.city,
        street: address.street, access_details: address.access_details, phone: address.phone,
        is_default: address.is_default, created_at: address.created_at, updated_at: address.updated_at,
      },
      status: subscription.status, start_date: subscription.start_date, end_date: subscription.end_date,
      payment_method: paymentMethod ? toPaymentMethodResponse(paymentMethod) : null,
      payment_deadline: subscription.payment_deadline,
      subtotal: Number(subscription.subtotal), fee_amount: Number(subscription.fee_amount),
      total_price: Number(subscription.total_price),
      created_at: subscription.created_at, updated_at: subscription.updated_at,
    };
  }
}
