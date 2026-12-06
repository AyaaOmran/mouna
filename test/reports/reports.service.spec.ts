import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DashboardService } from '../../project/src/modules/reports/dashboard.service.js';
import { ReportsService } from '../../project/src/modules/reports/reports.service.js';

function queryBuilder(rawRows: unknown[] = []) {
  const builder: Record<string, unknown> = {};
  for (const method of [
    'innerJoin', 'select', 'addSelect', 'where', 'andWhere', 'groupBy',
    'addGroupBy', 'orderBy', 'addOrderBy', 'offset', 'limit', 'clone',
  ]) {
    builder[method] = vi.fn(() => builder);
  }
  builder.getRawMany = vi.fn().mockResolvedValue(rawRows);
  return builder;
}

describe('ReportsService', () => {
  it('rejects a from-date after the to-date with INVALID_DATE_RANGE', async () => {
    const orders = { createQueryBuilder: vi.fn() };
    const service = new ReportsService(
      orders as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(service.sales({
      date_from: '2026-12-10',
      date_to: '2026-12-01',
      page: 1,
      limit: 20,
    })).rejects.toMatchObject({
      response: { code: 'INVALID_DATE_RANGE' },
    });
    expect(orders.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('rounds money and grandma dues half-up to cents', async () => {
    const base = queryBuilder();
    const countBuilder = queryBuilder([{ order_type: 'regular', grandma_id: 1, grandma_name: 'جدّة الاختبار' }]);
    const rowsBuilder = queryBuilder([{
      order_type: 'regular',
      grandma_id: 1,
      grandma_name: 'جدّة الاختبار',
      orders_count: '1',
      subtotal: '100.005',
      fees: '7.505',
      total: '107.510',
    }]);
    base.clone = vi.fn()
      .mockImplementationOnce(() => countBuilder)
      .mockImplementationOnce(() => rowsBuilder);

    const orders = { createQueryBuilder: vi.fn(() => base) };
    const service = new ReportsService(
      orders as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const result = await service.sales({
      date_from: '2099-01-10',
      date_to: '2099-01-10',
      page: 1,
      limit: 20,
    });

    expect(result.data).toEqual([{
      order_type: 'regular',
      grandma: { id: '1', name: 'جدّة الاختبار' },
      orders_count: 1,
      subtotal: 100.01,
      fees: 7.51,
      total: 107.51,
    }]);
  });

  it('rounds the commission platform share and grandma due half-up', async () => {
    const orderBuilder = queryBuilder([{
      grandma_id: 1,
      grandma_name: 'جدّة الاختبار',
      value: '100.005',
    }]);
    const subscriptionBuilder = queryBuilder([{
      grandma_id: 1,
      grandma_name: 'جدّة الاختبار',
      value: '10.005',
    }]);
    const orderItems = { createQueryBuilder: vi.fn(() => orderBuilder) };
    const deliveries = { createQueryBuilder: vi.fn(() => subscriptionBuilder) };
    const settings = { findOne: vi.fn().mockResolvedValue({ id: 1, commission_rate: '10.00' }) };

    const service = new ReportsService(
      {} as never,
      orderItems as never,
      {} as never,
      deliveries as never,
      {} as never,
      settings as never,
    );

    const result = await service.grandmaDues({
      date_from: '2099-01-10',
      date_to: '2099-01-10',
      page: 1,
      limit: 20,
    });

    expect(result.data[0]).toMatchObject({
      orders_value: 100.01,
      subscriptions_value: 10.01,
      total_value: 110.02,
      platform_share: 11,
      grandma_due: 99.02,
    });
  });

  it('returns 409 when the commission setting or rate is missing', async () => {
    for (const setting of [null, { id: 1, commission_rate: null }]) {
      const service = new ReportsService(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        { findOne: vi.fn().mockResolvedValue(setting) } as never,
      );

      await expect(service.grandmaDues({
        date_from: '2099-01-10',
        date_to: '2099-01-10',
        page: 1,
        limit: 20,
      })).rejects.toBeInstanceOf(ConflictException);
    }
  });
});

describe('DashboardService', () => {
  it('omits every block outside a single assigned dashboard key', async () => {
    const permissions = {
      find: vi.fn().mockResolvedValue([{ permission: { key: 'dashboard.view_stats' } }]),
    };
    const orders = {
      count: vi.fn()
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(4),
      find: vi.fn(),
    };
    const subscriptions = { count: vi.fn().mockResolvedValue(5) };
    const deliveries = { count: vi.fn().mockResolvedValue(6), find: vi.fn() };
    const products = { count: vi.fn().mockResolvedValue(7) };
    const storeDate = { today: vi.fn().mockReturnValue('2099-01-10') };

    const service = new DashboardService(
      orders as never,
      subscriptions as never,
      deliveries as never,
      products as never,
      permissions as never,
      storeDate as never,
    );

    const result = await service.get({ id: 42, role: 'admin' });

    expect(result).toHaveProperty('stats');
    expect(result).not.toHaveProperty('needs_attention');
    expect(result).not.toHaveProperty('latest_orders');
    expect(result).not.toHaveProperty('upcoming_deliveries');
    expect(orders.find).not.toHaveBeenCalled();
    expect(deliveries.find).not.toHaveBeenCalled();
  });

  it('bypasses block key checks for super_admin', async () => {
    const permissions = { find: vi.fn() };
    const orders = {
      count: vi.fn().mockResolvedValue(1),
      find: vi.fn().mockResolvedValue([]),
    };
    const subscriptions = { count: vi.fn().mockResolvedValue(1) };
    const deliveries = { count: vi.fn().mockResolvedValue(1), find: vi.fn().mockResolvedValue([]) };
    const products = { count: vi.fn().mockResolvedValue(1) };

    const service = new DashboardService(
      orders as never,
      subscriptions as never,
      deliveries as never,
      products as never,
      permissions as never,
      { today: vi.fn().mockReturnValue('2099-01-10') } as never,
    );

    const result = await service.get({ id: 1, role: 'super_admin' });

    expect(result).toHaveProperty('stats');
    expect(result).toHaveProperty('needs_attention');
    expect(result).toHaveProperty('latest_orders');
    expect(result).toHaveProperty('upcoming_deliveries');
    expect(permissions.find).not.toHaveBeenCalled();
  });

  it('rejects a reversed range before querying data', async () => {
    const service = new ReportsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(service.subscriptions({
      date_from: '2099-01-11',
      date_to: '2099-01-10',
    })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});
