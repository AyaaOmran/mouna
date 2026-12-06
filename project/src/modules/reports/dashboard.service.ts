import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Not, Raw, Repository } from 'typeorm';
import type { AuthenticatedRequestUser } from '../../common/guards/jwt-auth.guard.js';
import { StoreDate } from '../../common/store-date.service.js';
import { UserPermission } from '../identity/entities/user-permission.entity.js';
import { Order } from '../orders/entities/order.entity.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionDelivery } from '../subscriptions/entities/subscription-delivery.entity.js';
import { Product } from '../catalog/entities/product.entity.js';
import { mapAdminOrderSummary } from '../orders/admin-order-response.mapper.js';

const DASHBOARD_KEYS = {
  stats: 'dashboard.view_stats',
  attention: 'dashboard.view_attention_orders',
  upcoming: 'dashboard.view_upcoming_deliveries',
} as const;

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Subscription) private readonly subscriptions: Repository<Subscription>,
    @InjectRepository(SubscriptionDelivery) private readonly deliveries: Repository<SubscriptionDelivery>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(UserPermission) private readonly permissions: Repository<UserPermission>,
    private readonly storeDate: StoreDate,
  ) {}

  async get(user: AuthenticatedRequestUser) {
    const superAdmin = user.role === 'super_admin';
    let keys = new Set<string>();
    if (!superAdmin) {
      const assignments = await this.permissions.find({
        where: { user_id: user.id },
        relations: { permission: true },
      });
      keys = new Set(assignments.map((a) => a.permission?.key).filter((key): key is string => Boolean(key)));
    }

    const response: Record<string, unknown> = {};
    const today = this.storeDate.today();
    const end = this.addDays(today, 7);

    if (superAdmin || keys.has(DASHBOARD_KEYS.stats)) {
      const [pendingOrders, preparingOrders, activeSubscriptions, unavailableProducts] = await Promise.all([
        this.orders.count({ where: { status: 'pending' } }),
        this.orders.count({ where: { status: 'preparing' } }),
        this.subscriptions.count({ where: { status: 'active' } }),
        this.products.count({ where: [
          { status: Not('active') },
          { fulfillment_type: 'ready', stock: LessThanOrEqual('0') },
        ] }),
      ]);
      const orderUpcoming = await this.orders.count({
        where: { delivery_date: Raw((alias) => `${alias} BETWEEN :today AND :end`, { today, end }), status: Not(In(['delivered', 'cancelled'])) },
      });
      const deliveryUpcoming = await this.deliveries.count({
        where: { delivery_date: Raw((alias) => `${alias} BETWEEN :today AND :end`, { today, end }), status: In(['scheduled', 'preparing']) },
      });
      response.stats = {
        pending_orders: pendingOrders,
        preparing_orders: preparingOrders,
        upcoming_deliveries: orderUpcoming + deliveryUpcoming,
        active_subscriptions: activeSubscriptions,
        unavailable_products: unavailableProducts,
      };
    }

    if (superAdmin || keys.has(DASHBOARD_KEYS.attention)) {
      const [pendingReview, deliveringToday, preparationSoon, latest] = await Promise.all([
        this.orders.find({
          where: { status: 'pending' }, order: { id: 'DESC' }, take: 20,
          relations: { grandma: true, customer: true },
        }),
        this.orders.find({
          where: { delivery_date: today, status: Not(In(['delivered', 'cancelled'])) },
          order: { id: 'DESC' }, take: 20, relations: { grandma: true, customer: true },
        }),
        this.orders.find({
          where: { prepare_start_date: Raw((alias) => `${alias} BETWEEN :today AND :end`, { today, end }) },
          order: { id: 'DESC' }, take: 20, relations: { grandma: true, customer: true },
        }),
        this.orders.find({
          order: { id: 'DESC' }, take: 10, relations: { grandma: true, customer: true },
        }),
      ]);
      response.needs_attention = {
        pending_review: pendingReview.map(mapAdminOrderSummary),
        delivering_today: deliveringToday.map(mapAdminOrderSummary),
        preparation_starting_soon: preparationSoon.map(mapAdminOrderSummary),
      };
      response.latest_orders = latest.map(mapAdminOrderSummary);
    }

    if (superAdmin || keys.has(DASHBOARD_KEYS.upcoming)) {
      const [orders, deliveries] = await Promise.all([
        this.orders.find({
          where: { delivery_date: Raw((alias) => `${alias} BETWEEN :today AND :end`, { today, end }), status: Not(In(['delivered', 'cancelled'])) },
          relations: { grandma: true, customer: true },
          order: { delivery_date: 'ASC', id: 'ASC' }, take: 20,
        }),
        this.deliveries.find({
          where: { delivery_date: Raw((alias) => `${alias} BETWEEN :today AND :end`, { today, end }), status: In(['scheduled', 'preparing']) },
          order: { delivery_date: 'ASC', id: 'ASC' }, take: 20,
        }),
      ]);
      const merged = [
        ...orders.map((order) => ({ kind: 'order' as const, date: order.delivery_date!, id: order.id, order: mapAdminOrderSummary(order), subscription_delivery: null })),
        ...deliveries.map((delivery) => ({ kind: 'subscription_delivery' as const, date: delivery.delivery_date, id: delivery.id, order: null, subscription_delivery: {
          id: String(delivery.id), subscription_id: String(delivery.subscription_id), delivery_date: delivery.delivery_date,
          status: delivery.status, updated_at: delivery.updated_at.toISOString(),
        } })),
      ]
        .filter((item) => item.date >= today && item.date <= end)
        .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
        .slice(0, 20);
      response.upcoming_deliveries = merged;
    }

    return response;
  }

  private addDays(date: string, days: number): string {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  }
}
