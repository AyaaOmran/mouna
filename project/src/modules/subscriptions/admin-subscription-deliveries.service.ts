import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionDelivery, type SubscriptionDeliveryStatus } from './entities/subscription-delivery.entity.js';

type DeliveryFilters = {
  status?: SubscriptionDeliveryStatus;
  subscription_id?: number;
  date_from?: string;
  date_to?: string;
};

@Injectable()
export class AdminSubscriptionDeliveriesService {
  constructor(private readonly dataSource: DataSource) {}

  async list(page: number, limit: number, filters: DeliveryFilters) {
    const query = this.dataSource.getRepository(SubscriptionDelivery).createQueryBuilder('delivery');
    if (filters.status) query.andWhere('delivery.status = :status', { status: filters.status });
    if (filters.subscription_id) query.andWhere('delivery.subscription_id = :subscriptionId', { subscriptionId: filters.subscription_id });
    if (filters.date_from) query.andWhere('delivery.delivery_date >= :dateFrom', { dateFrom: filters.date_from });
    if (filters.date_to) query.andWhere('delivery.delivery_date <= :dateTo', { dateTo: filters.date_to });
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset)) return pageResult([], page, limit, await query.getCount());
    const [rows, total] = await query.orderBy('delivery.delivery_date', 'ASC')
      .addOrderBy('delivery.id', 'ASC').skip(offset).take(limit).getManyAndCount();
    return pageResult(rows.map((delivery) => this.response(delivery)), page, limit, total);
  }

  async update(id: number, status: 'preparing' | 'delivered' | 'cancelled', audit: (manager: EntityManager, delivery: SubscriptionDelivery) => Promise<void>) {
    return this.dataSource.transaction(async (manager) => {
      const deliveries = manager.getRepository(SubscriptionDelivery);
      const reference = await deliveries.findOneBy({ id });
      if (!reference) throw new NotFoundException({ code: 'NOT_FOUND', message: 'التوصيلة غير موجودة' });
      const subscription = await manager.getRepository(Subscription).findOne({
        where: { id: reference.subscription_id }, lock: { mode: 'pessimistic_write' },
      });
      const delivery = await deliveries.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!subscription || !delivery) throw new NotFoundException({ code: 'NOT_FOUND', message: 'التوصيلة غير موجودة' });
      const allowed = (delivery.status === 'scheduled' && (status === 'preparing' || status === 'cancelled'))
        || (delivery.status === 'preparing' && (status === 'delivered' || status === 'cancelled'));
      if (subscription.status !== 'active' || !allowed) {
        throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن تغيير حالة التوصيلة' });
      }
      delivery.status = status;
      const saved = await deliveries.save(delivery);
      const outstanding = await deliveries.countBy([{ subscription_id: subscription.id, status: 'scheduled' }, { subscription_id: subscription.id, status: 'preparing' }]);
      const delivered = await deliveries.countBy({ subscription_id: subscription.id, status: 'delivered' });
      if (outstanding === 0 && delivered > 0) {
        subscription.status = 'completed';
        await manager.getRepository(Subscription).save(subscription);
      }
      await audit(manager, saved);
      return this.response(saved);
    });
  }

  private response(delivery: SubscriptionDelivery) {
    const { id, subscription_id, delivery_date, status, updated_at } = delivery;
    return {
      id: String(id),
      subscription_id: String(subscription_id),
      delivery_date,
      status,
      updated_at,
    };
  }
}
