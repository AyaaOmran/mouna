import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { CustomerSubscriptionsService } from './customer-subscriptions.service.js';
import { Subscription, type SubscriptionStatus } from './entities/subscription.entity.js';

type Filters = { status?: SubscriptionStatus; plan_id?: number; grandma_id?: number; customer_id?: number };

@Injectable()
export class AdminSubscriptionsService {
  constructor(private readonly dataSource: DataSource, private readonly subscriptions: CustomerSubscriptionsService) {}

  async list(page: number, limit: number, filters: Filters) {
    const query = this.dataSource.getRepository(Subscription).createQueryBuilder('subscription')
      .leftJoinAndSelect('subscription.address', 'address')
      .leftJoinAndSelect('subscription.payment_method', 'paymentMethod')
      .innerJoin('subscription.plan', 'plan');
    if (filters.status) query.andWhere('subscription.status = :status', { status: filters.status });
    if (filters.plan_id) query.andWhere('subscription.plan_id = :planId', { planId: filters.plan_id });
    if (filters.grandma_id) query.andWhere('plan.grandma_id = :grandmaId', { grandmaId: filters.grandma_id });
    if (filters.customer_id) query.andWhere('subscription.customer_id = :customerId', { customerId: filters.customer_id });
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset)) return pageResult([], page, limit, await query.getCount());
    const [rows, total] = await query.orderBy('subscription.id', 'DESC').skip(offset).take(limit).getManyAndCount();
    return pageResult(await Promise.all(rows.map((subscription) => this.subscriptions.view(subscription, true))), page, limit, total);
  }

  detail(id: number) {
    return this.subscriptions.detailForAdmin(id);
  }
}
