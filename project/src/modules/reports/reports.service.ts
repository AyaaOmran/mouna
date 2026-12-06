import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemSetting } from '../identity/entities/system-setting.entity.js';
import { Grandma } from '../grandmas/entities/grandma.entity.js';
import { Order } from '../orders/entities/order.entity.js';
import { OrderItem } from '../orders/entities/order-item.entity.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionDelivery } from '../subscriptions/entities/subscription-delivery.entity.js';
import type { GrandmaDuesReportQuery, ReportRangeQuery, SalesReportQuery } from './dto/report-range.query.js';

function assertRange(dateFrom: string, dateTo: string) {
  if (dateFrom > dateTo) {
    throw new UnprocessableEntityException({
      code: 'INVALID_DATE_RANGE',
      message: 'تاريخ البداية يجب أن لا يتجاوز تاريخ النهاية',
    });
  }
}

function decimalToCents(value: string | number | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  const text = String(value).trim();
  if (!text) return 0n;
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [whole = '0', fraction = ''] = unsigned.split('.');
  const digits = fraction.padEnd(3, '0');
  const cents = BigInt(whole || '0') * 100n + BigInt(digits.slice(0, 2).padEnd(2, '0'));
  const rounded = cents + (digits[2] && digits[2] >= '5' ? 1n : 0n);
  return negative ? -rounded : rounded;
}

function centsToNumber(cents: bigint): number {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return Number(`${negative ? '-' : ''}${whole}.${fraction}`);
}

function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new Error('Division by zero');
  const sign = numerator < 0n ? -1n : 1n;
  const absNumerator = numerator < 0n ? -numerator : numerator;
  const quotient = absNumerator / denominator;
  const remainder = absNumerator % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return sign * rounded;
}

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem) private readonly orderItems: Repository<OrderItem>,
    @InjectRepository(Subscription) private readonly subscriptionRepository: Repository<Subscription>,
    @InjectRepository(SubscriptionDelivery) private readonly deliveries: Repository<SubscriptionDelivery>,
    @InjectRepository(Grandma) private readonly grandmas: Repository<Grandma>,
    @InjectRepository(SystemSetting) private readonly settings: Repository<SystemSetting>,
  ) {}

  async sales(query: SalesReportQuery) {
    assertRange(query.date_from, query.date_to);
    const base = this.orders.createQueryBuilder('o')
      .innerJoin('o.grandma', 'g')
      .where("o.status = 'delivered'")
      .andWhere('(o.created_at::date BETWEEN :dateFrom AND :dateTo OR o.delivery_date BETWEEN :dateFrom AND :dateTo OR EXISTS (SELECT 1 FROM order_status_histories h WHERE h.order_id = o.id AND h.status = \'delivered\' AND h.changed_at::date BETWEEN :dateFrom AND :dateTo))', {
        dateFrom: query.date_from, dateTo: query.date_to,
      });
    if (query.order_type) base.andWhere('o.order_type = :orderType', { orderType: query.order_type });
    if (query.grandma_id) base.andWhere('o.grandma_id = :grandmaId', { grandmaId: query.grandma_id });

    const countQuery = base.clone()
      .select('o.order_type', 'order_type')
      .addSelect('g.id', 'grandma_id')
      .addSelect('g.name', 'grandma_name')
      .groupBy('o.order_type').addGroupBy('g.id').addGroupBy('g.name');
    const groupedCount = await countQuery.getRawMany();
    const total = groupedCount.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    if (query.page > totalPages) {
      return { date_from: query.date_from, date_to: query.date_to, data: [], meta: { page: query.page, limit: query.limit, total, total_pages: totalPages } };
    }

    const rows = await base.clone()
      .select('o.order_type', 'order_type')
      .addSelect('g.id', 'grandma_id')
      .addSelect('g.name', 'grandma_name')
      .addSelect('COUNT(*)', 'orders_count')
      .addSelect('SUM(o.subtotal)', 'subtotal')
      .addSelect('SUM(o.fee_amount)', 'fees')
      .addSelect('SUM(o.total_amount)', 'total')
      .groupBy('o.order_type').addGroupBy('g.id').addGroupBy('g.name')
      .orderBy('g.name', 'ASC').addOrderBy('o.order_type', 'ASC').addOrderBy('g.id', 'ASC')
      .offset((query.page - 1) * query.limit).limit(query.limit)
      .getRawMany();

    return {
      date_from: query.date_from,
      date_to: query.date_to,
      data: rows.map((row) => ({
        order_type: row.order_type,
        grandma: { id: String(row.grandma_id), name: row.grandma_name },
        orders_count: Number(row.orders_count),
        subtotal: centsToNumber(decimalToCents(row.subtotal)),
        fees: centsToNumber(decimalToCents(row.fees)),
        total: centsToNumber(decimalToCents(row.total)),
      })),
      meta: { page: query.page, limit: query.limit, total, total_pages: totalPages },
    };
  }

  async subscriptions(query: ReportRangeQuery) {
    assertRange(query.date_from, query.date_to);
    const activeCount = await this.subscriptionRepository.createQueryBuilder('s')
      .where("s.status = 'active'").andWhere('s.created_at::date BETWEEN :dateFrom AND :dateTo', { dateFrom: query.date_from, dateTo: query.date_to })
      .getCount();
    const completedCount = await this.subscriptionRepository.createQueryBuilder('s')
      .where("s.status = 'completed'").andWhere('s.created_at::date BETWEEN :dateFrom AND :dateTo', { dateFrom: query.date_from, dateTo: query.date_to })
      .getCount();
    const deliveredCount = await this.deliveries.createQueryBuilder('d')
      .where("d.status = 'delivered'").andWhere('d.delivery_date BETWEEN :dateFrom AND :dateTo', { dateFrom: query.date_from, dateTo: query.date_to })
      .getCount();
    return { date_from: query.date_from, date_to: query.date_to, active_count: activeCount, completed_count: completedCount, delivered_deliveries_count: deliveredCount };
  }

  async grandmaDues(query: GrandmaDuesReportQuery) {
    assertRange(query.date_from, query.date_to);
    const setting = await this.settings.findOne({ where: { id: 1 } });
    if (!setting || setting.commission_rate === null) {
      throw new ConflictException({ code: 'CONFLICT', message: 'نسبة عمولة المنصة غير مضبوطة' });
    }

    const orderBase = this.orderItems.createQueryBuilder('i')
      .innerJoin('i.order', 'o')
      .innerJoin('o.grandma', 'g')
      .select('g.id', 'grandma_id').addSelect('g.name', 'grandma_name')
      .addSelect('SUM(i.quantity * i.unit_price)', 'value')
      .where("o.status = 'delivered'")
      .andWhere('(o.delivery_date BETWEEN :dateFrom AND :dateTo OR (o.delivery_date IS NULL AND EXISTS (SELECT 1 FROM order_status_histories h WHERE h.order_id = o.id AND h.status = \'delivered\' AND h.changed_at::date BETWEEN :dateFrom AND :dateTo)))', { dateFrom: query.date_from, dateTo: query.date_to });
    if (query.grandma_id) orderBase.andWhere('g.id = :grandmaId', { grandmaId: query.grandma_id });
    const orderRows = await orderBase.groupBy('g.id').addGroupBy('g.name').getRawMany();

    const subscriptionBase = this.deliveries.createQueryBuilder('d')
      .innerJoin('d.subscription', 's')
      .innerJoin('s.plan', 'p')
      .innerJoin('p.grandma', 'g')
      .select('g.id', 'grandma_id').addSelect('g.name', 'grandma_name')
      .addSelect('SUM(s.subtotal / p.deliveries_count)', 'value')
      .where("d.status = 'delivered'")
      .andWhere('d.delivery_date BETWEEN :dateFrom AND :dateTo', { dateFrom: query.date_from, dateTo: query.date_to });
    if (query.grandma_id) subscriptionBase.andWhere('g.id = :grandmaId', { grandmaId: query.grandma_id });
    const subscriptionRows = await subscriptionBase.groupBy('g.id').addGroupBy('g.name').getRawMany();

    const map = new Map<number, { id: number; name: string; orders: bigint; subscriptions: bigint }>();
    for (const row of orderRows) {
      const id = Number(row.grandma_id);
      const current = map.get(id) ?? { id, name: row.grandma_name, orders: 0n, subscriptions: 0n };
      current.orders += decimalToCents(row.value);
      map.set(id, current);
    }
    for (const row of subscriptionRows) {
      const id = Number(row.grandma_id);
      const current = map.get(id) ?? { id, name: row.grandma_name, orders: 0n, subscriptions: 0n };
      current.subscriptions += decimalToCents(row.value);
      map.set(id, current);
    }

    const all = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id - b.id);
    const total = all.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const commissionHundredths = decimalToCents(setting.commission_rate); // commission percent scaled to 2 decimals
    const start = (query.page - 1) * query.limit;
    const pageRows = query.page > totalPages ? [] : all.slice(start, start + query.limit);

    return {
      date_from: query.date_from,
      date_to: query.date_to,
      commission_rate: Number(setting.commission_rate),
      data: pageRows.map((row) => {
        const totalValue = row.orders + row.subscriptions;
        const platformShare = divideRoundHalfUp(totalValue * commissionHundredths, 10000n);
        return {
          grandma: { id: String(row.id), name: row.name },
          orders_value: centsToNumber(row.orders),
          subscriptions_value: centsToNumber(row.subscriptions),
          total_value: centsToNumber(totalValue),
          platform_share: centsToNumber(platformShare),
          grandma_due: centsToNumber(totalValue - platformShare),
        };
      }),
      meta: { page: query.page, limit: query.limit, total, total_pages: totalPages },
    };
  }
}
