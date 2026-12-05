import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { ActivityLogService } from '../identity/activity-log.service.js';
import { SubscriptionRefundService } from '../payments/subscription-refund.service.js';
import { SubscriptionCancellationRequest, type CancellationRequestStatus } from './entities/subscription-cancellation-request.entity.js';
import { SubscriptionDelivery } from './entities/subscription-delivery.entity.js';
import { Subscription } from './entities/subscription.entity.js';

@Injectable()
export class AdminSubscriptionCancellationsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly refunds: SubscriptionRefundService,
    private readonly activity: ActivityLogService,
  ) {}

  async list(page: number, limit: number, status?: CancellationRequestStatus) {
    const query = this.dataSource.getRepository(SubscriptionCancellationRequest).createQueryBuilder('request');
    if (status) query.where('request.status = :status', { status });
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset)) return pageResult([], page, limit, await query.getCount());
    const [rows, total] = await query.orderBy('request.id', 'DESC').skip(offset).take(limit).getManyAndCount();
    return pageResult(rows.map((request) => this.response(request)), page, limit, total);
  }

  async review(id: number, actorId: number, refund?: { amount: number; reason: string }) {
    return this.dataSource.transaction(async (manager) => {
      const requests = manager.getRepository(SubscriptionCancellationRequest);
      const reference = await requests.findOneBy({ id });
      if (!reference) throw new NotFoundException({ code: 'NOT_FOUND', message: 'طلب الإلغاء غير موجود' });
      const subscription = await manager.getRepository(Subscription).findOne({
        where: { id: reference.subscription_id }, lock: { mode: 'pessimistic_write' },
      });
      const request = await requests.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!subscription || !request) throw new NotFoundException({ code: 'NOT_FOUND', message: 'طلب الإلغاء غير موجود' });
      if (request.status !== 'pending' || subscription.status !== 'active') {
        throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن مراجعة طلب الإلغاء' });
      }
      if (refund) {
        const reason = refund.reason.trim();
        if (!reason) throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'سبب الاسترداد مطلوب' });
        const recorded = await this.refunds.record(manager, subscription.id, actorId, refund.amount.toFixed(2), reason);
        subscription.status = 'cancelled';
        await manager.getRepository(Subscription).save(subscription);
        await manager.getRepository(SubscriptionDelivery).update(
          { subscription_id: subscription.id, status: 'scheduled' }, { status: 'cancelled' },
        );
        await this.activity.record(manager, actorId, 'refund.create', 'refund', recorded.id);
      }
      request.status = refund ? 'approved' : 'rejected';
      request.reviewed_by = actorId;
      request.reviewed_at = new Date();
      const saved = await requests.save(request);
      await this.activity.record(manager, actorId, `subscription_cancellation.${request.status}`, 'subscription_cancellation', saved.id);
      return this.response(saved);
    });
  }

  async refund(subscriptionId: number, actorId: number, amount: number, reason: string) {
    const trimmed = reason.trim();
    if (!trimmed) throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'سبب الاسترداد مطلوب' });
    return this.dataSource.transaction(async (manager) => {
      const subscription = await manager.getRepository(Subscription).findOne({
        where: { id: subscriptionId }, lock: { mode: 'pessimistic_write' },
      });
      if (!subscription) throw new NotFoundException({ code: 'NOT_FOUND', message: 'الاشتراك غير موجود' });
      const refund = await this.refunds.record(manager, subscription.id, actorId, amount.toFixed(2), trimmed);
      await this.activity.record(manager, actorId, 'refund.create', 'refund', refund.id);
      return {
        id: String(refund.id),
        order_id: refund.order_id == null ? null : String(refund.order_id),
        subscription_id:
          refund.subscription_id == null ? null : String(refund.subscription_id),
        amount: Number(refund.amount),
        reason: refund.reason,
        recorded_by: String(refund.recorded_by),
        recorded_at: refund.recorded_at,
      };
    });
  }

  private response(request: SubscriptionCancellationRequest) {
    const { id, subscription_id, requested_at, reason, status, reviewed_by, reviewed_at } = request;
    return {
      id: String(id),
      subscription_id: String(subscription_id),
      requested_at,
      reason,
      status,
      reviewed_by: reviewed_by == null ? null : String(reviewed_by),
      reviewed_at,
    };
  }
}
