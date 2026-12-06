import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import { DeliveryPeriod } from '../delivery/entities/delivery-period.entity.js';
import { Address } from '../identity/entities/address.entity.js';
import {
  User,
  UserRole,
  UserStatus,
} from '../identity/entities/user.entity.js';
import { PaymentMethod } from '../payments/entities/payment-method.entity.js';
import { PaymentMethodType } from '../payments/enums/payment-method-type.enum.js';
import { PaymentTransaction } from '../payments/entities/payment-transaction.entity.js';
import { Refund } from '../payments/entities/refund.entity.js';
import { OrderRefundService } from '../payments/order-refund.service.js';
import { AdminOrdersService } from './admin-orders.service.js';
import type { AdminListOrdersQuery } from './dto/admin-list-orders.query.js';
import { OrderEventDetail } from './entities/order-event-detail.entity.js';
import { OrderGiftDetail } from './entities/order-gift-detail.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderShippingDetail } from './entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';
import { Order } from './entities/order.entity.js';
import { mapOrderToResponse } from './order-response.mapper.js';

const secret = '$argon2id$admin-order-secret';

function customerUser(): User {
  return {
    id: 11,
    role: UserRole.CUSTOMER,
    first_name: 'لينا',
    last_name: 'صالح',
    phone: '+963900000011',
    password_hash: secret,
    status: UserStatus.ACTIVE,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z'),
  } as User;
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 42,
    customer_id: 11,
    grandma_id: 3,
    order_type: 'regular',
    is_scheduled: false,
    is_gift: false,
    status: 'pending',
    payment_status: 'unpaid',
    payment_method_id: 4,
    address_id: 10,
    delivery_date: '2026-12-02',
    delivery_period_id: 2,
    prepare_start_date: '2026-12-01',
    subtotal: '10.00',
    fee_amount: '5.00',
    total_amount: '15.00',
    customer_notes: 'ملاحظة',
    delivery_responsible_note: 'عند الباب',
    cancel_reason: null,
    inventory_held: true,
    created_at: new Date('2026-12-01T10:00:00.000Z'),
    updated_at: new Date('2026-12-01T11:00:00.000Z'),
    grandma: {
      id: 3,
      name: 'جدّة',
      admin_phone: '+963911111111',
      order_hours_from: '09:00:00',
      order_hours_to: '17:30:00',
    },
    customer: customerUser(),
    ...overrides,
  } as Order;
}

function queryBuilder() {
  return {
    innerJoin: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    getCount: vi.fn().mockResolvedValue(0),
  };
}

function listQuery(
  overrides: Partial<AdminListOrdersQuery> = {},
): AdminListOrdersQuery {
  return {
    page: 1,
    limit: 20,
    sort: 'created_at_desc',
    ...overrides,
  } as AdminListOrdersQuery;
}

describe('AdminOrdersService', () => {
  let service: AdminOrdersService;
  let ordersRepo: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let qb: ReturnType<typeof queryBuilder>;
  let repos: Map<unknown, Record<string, ReturnType<typeof vi.fn>>>;
  let activity: { record: ReturnType<typeof vi.fn> };
  let notifications: {
    orderConfirmed: ReturnType<typeof vi.fn>;
    orderApproved: ReturnType<typeof vi.fn>;
    orderRejected: ReturnType<typeof vi.fn>;
    orderCancelledByAdmin: ReturnType<typeof vi.fn>;
    orderFulfillmentChanged: ReturnType<typeof vi.fn>;
  };
  let products: { restoreStockForOrder: ReturnType<typeof vi.fn> };
  let orderRefunds: { record: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    qb = queryBuilder();
    ordersRepo = {
      createQueryBuilder: vi.fn().mockReturnValue(qb),
      findOne: vi.fn(),
    };
    repos = new Map();
    activity = { record: vi.fn().mockResolvedValue(undefined) };
    notifications = {
      orderConfirmed: vi.fn().mockResolvedValue(undefined),
      orderApproved: vi.fn().mockResolvedValue(undefined),
      orderRejected: vi.fn().mockResolvedValue(undefined),
      orderCancelledByAdmin: vi.fn().mockResolvedValue(undefined),
      orderFulfillmentChanged: vi.fn().mockResolvedValue(undefined),
    };
    products = { restoreStockForOrder: vi.fn().mockResolvedValue(undefined) };
    orderRefunds = { record: vi.fn() };
    const dataSource = {
      getRepository: vi.fn((entity: { name?: string }) => {
        const repo = repos.get(entity);
        if (!repo)
          throw new Error(`Unexpected repository ${entity.name ?? 'unknown'}`);
        return repo;
      }),
      transaction: vi.fn(
        async (work: (manager: unknown) => Promise<unknown>) => work(dataSource),
      ),
    };
    service = new AdminOrdersService(
      ordersRepo as unknown as Repository<Order>,
      dataSource as unknown as DataSource,
      activity as never,
      notifications as never,
      products as never,
      orderRefunds as unknown as OrderRefundService,
    );
  });

  it('uses default pagination and does not filter order type', async () => {
    qb.getManyAndCount.mockResolvedValue([[makeOrder()], 1]);

    const result = await service.list(listQuery());

    expect(qb.skip).toHaveBeenCalledWith(0);
    expect(qb.take).toHaveBeenCalledWith(20);
    expect(qb.andWhere).not.toHaveBeenCalled();
    expect(qb.orderBy).toHaveBeenCalledWith('ord.created_at', 'DESC');
    expect(qb.addOrderBy).toHaveBeenCalledWith('ord.id', 'DESC');
    expect(qb.innerJoin).toHaveBeenCalledWith('ord.customer', 'customer');
    expect(qb.innerJoin).toHaveBeenCalledWith('ord.grandma', 'grandma');
    const columns = qb.addSelect.mock.calls.flatMap(
      (call) => call[0] as string[],
    );
    expect(columns).toEqual(
      expect.arrayContaining([
        'customer.id',
        'customer.phone',
        'grandma.id',
        'grandma.name',
      ]),
    );
    expect(columns).not.toContain('customer.password_hash');
    expect(result.meta).toEqual({
      page: 1,
      limit: 20,
      total: 1,
      total_pages: 1,
    });
    expect(result.data[0]).toMatchObject({
      id: '42',
      grandma: { id: '3', name: 'جدّة' },
      customer: {
        id: '11',
        role: 'customer',
        first_name: 'لينا',
        phone: '+963900000011',
      },
    });
    expect(JSON.stringify(result)).not.toContain('password_hash');
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it('returns an empty page when there are no rows', async () => {
    const result = await service.list(listQuery());

    expect(result).toEqual({
      data: [],
      meta: { page: 1, limit: 20, total: 0, total_pages: 0 },
    });
  });

  it('returns an empty page past the last page', async () => {
    qb.getManyAndCount.mockResolvedValue([[makeOrder()], 1]);

    const result = await service.list(listQuery({ page: 3 }));

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({
      page: 3,
      limit: 20,
      total: 1,
      total_pages: 1,
    });
  });

  it.each([
    [
      'status',
      { status: 'preparing' as const },
      'ord.status = :status',
      { status: 'preparing' },
    ],
    [
      'payment_status',
      { payment_status: 'paid' as const },
      'ord.payment_status = :paymentStatus',
      { paymentStatus: 'paid' },
    ],
    [
      'order_type',
      { order_type: 'event' as const },
      'ord.order_type = :orderType',
      { orderType: 'event' },
    ],
    [
      'grandma_id',
      { grandma_id: 8 },
      'ord.grandma_id = :grandmaId',
      { grandmaId: 8 },
    ],
    [
      'customer_id',
      { customer_id: 15 },
      'ord.customer_id = :customerId',
      { customerId: 15 },
    ],
    [
      'is_scheduled',
      { is_scheduled: false },
      'ord.is_scheduled = :isScheduled',
      { isScheduled: false },
    ],
    ['is_gift', { is_gift: true }, 'ord.is_gift = :isGift', { isGift: true }],
  ])('filters by %s', async (_name, filters, sql, params) => {
    await service.list(listQuery(filters));

    expect(qb.andWhere).toHaveBeenCalledWith(sql, params);
  });

  it('applies inclusive UTC created_at bounds', async () => {
    await service.list(
      listQuery({ date_from: '2026-03-01', date_to: '2026-03-01' }),
    );

    expect(qb.andWhere).toHaveBeenCalledWith('ord.created_at >= :dateFrom', {
      dateFrom: new Date('2026-03-01T00:00:00.000Z'),
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      'ord.created_at < :dateToExclusive',
      {
        dateToExclusive: new Date('2026-03-02T00:00:00.000Z'),
      },
    );
  });

  it.each([
    ['created_at_desc', 'ord.created_at', 'DESC'],
    ['created_at_asc', 'ord.created_at', 'ASC'],
    ['delivery_date', 'ord.delivery_date', 'ASC'],
    ['prepare_start_date', 'ord.prepare_start_date', 'ASC'],
  ] as const)('sorts by %s with id DESC', async (sort, column, direction) => {
    await service.list(listQuery({ sort }));

    expect(qb.orderBy).toHaveBeenCalledWith(column, direction);
    expect(qb.addOrderBy).toHaveBeenCalledWith('ord.id', 'DESC');
  });

  it('ignores a sort value outside the allowlist', async () => {
    await service.list(
      listQuery({
        sort: 'ord.id; drop table orders' as AdminListOrdersQuery['sort'],
      }),
    );

    expect(qb.orderBy).toHaveBeenCalledWith('ord.created_at', 'DESC');
    expect(qb.addOrderBy).toHaveBeenCalledWith('ord.id', 'DESC');
    expect(JSON.stringify(qb.orderBy.mock.calls)).not.toContain('drop');
  });

  it('returns every order type to orders.view', async () => {
    qb.getManyAndCount.mockResolvedValue([
      [
        makeOrder({ id: 1, order_type: 'regular', is_gift: false }),
        makeOrder({ id: 2, order_type: 'shipping', is_gift: false }),
        makeOrder({ id: 3, order_type: 'event', is_gift: false }),
        makeOrder({ id: 4, order_type: 'regular', is_gift: true }),
      ],
      4,
    ]);

    const result = await service.list(listQuery());

    expect(qb.andWhere).not.toHaveBeenCalled();
    expect(result.data.map((row) => [row.order_type, row.is_gift])).toEqual([
      ['regular', false],
      ['shipping', false],
      ['event', false],
      ['regular', true],
    ]);
  });

  it('returns the admin detail for any customer and keeps the customer payload unchanged', async () => {
    const order = makeOrder();
    const items = [
      {
        id: 1,
        order_id: 42,
        product_id: 9,
        product_name: 'مربى',
        quantity: '2',
        unit_price: '5.00',
      },
    ];
    const timeline = [
      {
        id: 5,
        order_id: 42,
        status: 'pending' as const,
        changed_by: 11,
        changed_at: new Date('2026-12-01T10:00:00.000Z'),
        note: null,
      },
    ];
    const zone = { id: 8, name: 'المزة', fee: '5.00', isActive: true };
    const address = {
      id: 10,
      delivery_zone_id: 8,
      delivery_zone: zone,
      city: 'دمشق',
      street: 'شارع',
      access_details: null,
      phone: '+963900000011',
      is_default: true,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-02T00:00:00.000Z'),
      deleted_at: null,
    };
    const period = {
      id: 2,
      name: 'صباحاً',
      startTime: '09:00:00',
      endTime: '12:00:00',
    };
    const paymentMethod = {
      id: 4,
      name: 'نقداً',
      type: PaymentMethodType.CashOnDelivery,
      isActive: true,
    };
    const shipping = {
      shipping_city_id: null,
      recipient_city: 'عمّان',
      recipient_name: 'هدى',
      recipient_phone: '+962790000000',
      recipient_address: 'شارع',
      preferred_send_date: '2026-12-03',
      shipping_notes: null,
      shipping_company_name: 'بريد',
      tracking_number: 'TRK-1',
      shipping_country: { id: 6, name: 'الأردن', fee: '12.00', isActive: true },
    };
    const event = {
      event_type: 'birthday' as const,
      event_date: '2026-12-04',
      event_time: '18:30:00',
      guests_count: 20,
      event_address: 'قاعة',
      contact_phone: '+963944444444',
      special_notes: null,
      delivery_zone: zone,
    };
    const gift = {
      recipient_name: 'سامي',
      recipient_phone: '+963955555555',
      recipient_address: 'بيت',
      wrapping_type: 'قماش',
      card_message: 'مبروك',
      sender_name: 'لينا',
      hide_sender: false,
      recipient_delivery_zone: zone,
    };
    const transactions = [
      {
        id: 70,
        order_id: 42,
        subscription_id: null,
        payment_method_id: 4,
        gateway_reference: 'gw-1',
        amount: '15.00',
        status: 'succeeded' as const,
        failure_reason: null,
        created_at: new Date('2026-12-01T10:05:00.000Z'),
        updated_at: new Date('2026-12-01T10:06:00.000Z'),
      },
    ];
    const refunds = [
      {
        id: 80,
        order_id: 42,
        subscription_id: null,
        amount: '1.00',
        reason: 'جزء',
        recorded_by: 3,
        recorded_at: new Date('2026-12-02T00:00:00.000Z'),
      },
    ];
    ordersRepo.findOne.mockResolvedValue(order);
    repos.set(User, { findOne: vi.fn().mockResolvedValue(customerUser()) });
    repos.set(OrderItem, { find: vi.fn().mockResolvedValue(items) });
    repos.set(OrderStatusHistory, {
      find: vi.fn().mockResolvedValue(timeline),
    });
    repos.set(OrderGiftDetail, { findOne: vi.fn().mockResolvedValue(gift) });
    repos.set(OrderShippingDetail, {
      findOne: vi.fn().mockResolvedValue(shipping),
    });
    repos.set(OrderEventDetail, { findOne: vi.fn().mockResolvedValue(event) });
    repos.set(PaymentMethod, {
      findOne: vi.fn().mockResolvedValue(paymentMethod),
    });
    repos.set(DeliveryPeriod, { findOne: vi.fn().mockResolvedValue(period) });
    repos.set(Address, { findOne: vi.fn().mockResolvedValue(address) });
    repos.set(PaymentTransaction, {
      find: vi.fn().mockResolvedValue(transactions),
    });
    repos.set(Refund, { find: vi.fn().mockResolvedValue(refunds) });

    const result = await service.getById(42);

    expect(ordersRepo.findOne).toHaveBeenCalledWith({
      where: { id: 42 },
      relations: { grandma: true },
    });
    expect(repos.get(User)?.findOne).toHaveBeenCalledWith({
      where: { id: 11 },
      select: {
        id: true,
        role: true,
        first_name: true,
        last_name: true,
        phone: true,
        status: true,
        created_at: true,
        updated_at: true,
      },
    });
    expect(repos.get(Address)?.findOne).toHaveBeenCalledWith({
      where: { id: 10 },
      relations: { delivery_zone: true },
    });
    expect(repos.get(PaymentTransaction)?.find).toHaveBeenCalledWith({
      where: { order_id: 42 },
      order: { created_at: 'ASC', id: 'ASC' },
    });
    expect(repos.get(Refund)?.find).toHaveBeenCalledWith({
      where: { order_id: 42 },
      order: { recorded_at: 'ASC', id: 'ASC' },
    });
    expect(result).toMatchObject({
      id: '42',
      customer: { id: '11', first_name: 'لينا' },
      delivery_responsible_note: 'عند الباب',
      grandma_contact: {
        admin_phone: '+963911111111',
        order_hours_from: '09:00',
        order_hours_to: '17:30',
      },
      address: { id: '10', delivery_zone: { id: '8', name: 'المزة', fee: 5 } },
      shipping: {
        tracking_number: 'TRK-1',
        shipping_country: { id: '6' },
        shipping_city_id: null,
      },
      event: { event_type: 'birthday', event_time: '18:30' },
      gift: { wrapping_type: 'قماش', hide_sender: false },
      payment_method: { id: '4', type: 'cash_on_delivery' },
      timeline: [{ id: '5', status: 'pending', changed_by: '11' }],
      payment_transactions: [
        { id: '70', order_id: '42', amount: 15, status: 'succeeded' },
      ],
      refunds: [{ id: '80', amount: 1, reason: 'جزء', recorded_by: '3' }],
    });
    expect(JSON.stringify(result)).not.toContain('password_hash');
    expect(JSON.stringify(result)).not.toContain(secret);

    const customerBody = mapOrderToResponse({
      order,
      items: items as never,
      timeline: timeline as never,
      paymentMethod: paymentMethod as PaymentMethod,
      address: address as Address,
      deliveryPeriod: period as DeliveryPeriod,
      gift: gift as OrderGiftDetail,
      shipping: shipping as OrderShippingDetail,
      event: event as OrderEventDetail,
    });
    expect(customerBody).not.toHaveProperty('delivery_responsible_note');
    expect(customerBody).not.toHaveProperty('customer');
    expect(customerBody).not.toHaveProperty('grandma_contact');
    expect(customerBody.payment_transactions).toEqual([]);
    expect(customerBody.refunds).toEqual([]);
  });

  it('returns 404 when the order does not exist', async () => {
    ordersRepo.findOne.mockResolvedValue(null);

    await expect(service.getById(99)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getById(99)).rejects.toMatchObject({
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
  });

  function stageOrder(
    order: Order,
    method: { id: number; type: PaymentMethodType } | null,
  ) {
    const orderRepo = {
      findOne: vi.fn().mockResolvedValue(order),
      save: vi.fn(async (entity: Order) => entity),
    };
    const history = {
      create: vi.fn((value: object) => value),
      save: vi.fn(async (value: object) => value),
    };
    repos.set(Order, orderRepo);
    repos.set(OrderStatusHistory, history);
    repos.set(PaymentMethod, {
      findOne: vi.fn().mockResolvedValue(method),
    });
    const loaded = { id: String(order.id), status: order.status };
    const getById = vi
      .spyOn(service, 'getById')
      .mockResolvedValue(loaded as never);
    return { orderRepo, history, getById, loaded };
  }

  const cash = { id: 4, type: PaymentMethodType.CashOnDelivery };

  it('confirms a pending cash order when it is marked paid', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);

    const result = await service.update(42, 7, { payment_status: 'paid' });

    expect(result).toBe(staged.loaded);
    expect(staged.orderRepo.findOne).toHaveBeenCalledWith({
      where: { id: 42 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(order.status).toBe('confirmed');
    expect(order.payment_status).toBe('paid');
    expect(order.delivery_responsible_note).toBe('عند الباب');
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(staged.history.create).toHaveBeenCalledWith({
      order_id: 42,
      status: 'confirmed',
      changed_by: 7,
      note: null,
    });
    expect(notifications.orderConfirmed).toHaveBeenCalledTimes(1);
    expect(activity.record).toHaveBeenCalledTimes(1);
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.payment.mark_paid',
      'order',
      42,
    );
  });

  it('marks a confirmed cash order paid without history or a status notification', async () => {
    const order = makeOrder({ status: 'confirmed' });
    const staged = stageOrder(order, cash);

    await service.update(42, 7, { payment_status: 'paid' });

    expect(order.status).toBe('confirmed');
    expect(order.payment_status).toBe('paid');
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
    expect(activity.record).toHaveBeenCalledTimes(1);
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.payment.mark_paid',
      'order',
      42,
    );
  });

  it('rejects an electronic order with 409', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, {
      id: 4,
      type: PaymentMethodType.Electronic,
    });

    await expect(
      service.update(42, 7, { payment_status: 'paid' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(order.status).toBe('pending');
    expect(order.payment_status).toBe('unpaid');
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
  });

  it('rejects an already-paid order with 409', async () => {
    const order = makeOrder({ status: 'confirmed', payment_status: 'paid' });
    const staged = stageOrder(order, cash);

    await expect(
      service.update(42, 7, { payment_status: 'paid' }),
    ).rejects.toMatchObject({
      response: { code: 'CONFLICT' },
    });
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(staged.history.save).not.toHaveBeenCalled();
  });

  it.each(['cancelled', 'delivered', 'preparing', 'ready', 'out_for_delivery'] as const)(
    'rejects marking a %s order paid with 409',
    async (status) => {
      const order = makeOrder({ status });
      const staged = stageOrder(order, cash);

      await expect(
        service.update(42, 7, {
          payment_status: 'paid',
          delivery_responsible_note: 'لا يُحفظ',
        }),
      ).rejects.toMatchObject({ response: { code: 'CONFLICT' } });
      expect(order.delivery_responsible_note).toBe('عند الباب');
      expect(staged.orderRepo.save).not.toHaveBeenCalled();
      expect(notifications.orderConfirmed).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
    },
  );

  it('updates only the delivery note and does not notify or change status', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);

    await service.update(42, 7, { delivery_responsible_note: '' });

    expect(order.delivery_responsible_note).toBe('');
    expect(order.status).toBe('pending');
    expect(order.payment_status).toBe('unpaid');
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
    expect(activity.record).toHaveBeenCalledTimes(1);
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.delivery_note.update',
      'order',
      42,
    );
  });

  it('stores an explicit null delivery note', async () => {
    const order = makeOrder();
    stageOrder(order, cash);

    await service.update(42, 7, { delivery_responsible_note: null });

    expect(order.delivery_responsible_note).toBeNull();
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
  });

  it('applies a note and a pending cash payment in one transaction', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);

    await service.update(42, 7, {
      delivery_responsible_note: 'سلّم للجارة',
      payment_status: 'paid',
    });

    expect(staged.orderRepo.save).toHaveBeenCalledTimes(1);
    expect(order.delivery_responsible_note).toBe('سلّم للجارة');
    expect(order.status).toBe('confirmed');
    expect(order.payment_status).toBe('paid');
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(notifications.orderConfirmed).toHaveBeenCalledTimes(1);
    expect(activity.record.mock.calls.map((call) => call[2])).toEqual([
      'order.delivery_note.update',
      'order.payment.mark_paid',
    ]);
  });

  it('rejects an empty update before opening a transaction', async () => {
    await expect(service.update(42, 7, {})).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('returns 404 when the locked order is missing', async () => {
    const orderRepo = {
      findOne: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    };
    repos.set(Order, orderRepo);

    await expect(
      service.update(99, 7, { delivery_responsible_note: 'ملاحظة' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(orderRepo.save).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('does not load the updated order when a related write fails', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);
    notifications.orderConfirmed.mockRejectedValueOnce(
      new Error('notification write failed'),
    );

    await expect(
      service.update(42, 7, { payment_status: 'paid' }),
    ).rejects.toThrow('notification write failed');
    expect(staged.orderRepo.save).toHaveBeenCalledTimes(1);
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('approves a pending unpaid regular cash order and leaves it unpaid', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);

    const result = await service.approve(42, 7);

    expect(result).toBe(staged.loaded);
    expect(staged.orderRepo.findOne).toHaveBeenCalledWith({
      where: { id: 42 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(order.status).toBe('confirmed');
    expect(order.payment_status).toBe('unpaid');
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(staged.history.create).toHaveBeenCalledWith({
      order_id: 42,
      status: 'confirmed',
      changed_by: 7,
      note: null,
    });
    expect(notifications.orderApproved).toHaveBeenCalledTimes(1);
    expect(notifications.orderApproved).toHaveBeenCalledWith(
      expect.anything(),
      11,
      42,
    );
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
    expect(activity.record).toHaveBeenCalledTimes(1);
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.approve',
      'order',
      42,
    );
    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
  });

  it.each([
    ['confirmed', { status: 'confirmed' as const }],
    ['cancelled', { status: 'cancelled' as const }],
    ['delivered', { status: 'delivered' as const }],
    ['preparing', { status: 'preparing' as const }],
    ['ready', { status: 'ready' as const }],
    ['out_for_delivery', { status: 'out_for_delivery' as const }],
    ['paid', { payment_status: 'paid' as const }],
    ['shipping', { order_type: 'shipping' as const }],
    ['event', { order_type: 'event' as const }],
  ])('rejects approval of a %s order with 409', async (_label, overrides) => {
    const order = makeOrder(overrides);
    const staged = stageOrder(order, cash);

    await expect(service.approve(42, 7)).rejects.toMatchObject({
      response: { code: 'INVALID_STATE_TRANSITION' },
    });
    expect(order.status).toBe(overrides.status ?? 'pending');
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(notifications.orderApproved).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('rejects approval of an electronic order with 409', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, {
      id: 4,
      type: PaymentMethodType.Electronic,
    });

    await expect(service.approve(42, 7)).rejects.toMatchObject({
      response: { code: 'INVALID_STATE_TRANSITION' },
    });
    expect(order.status).toBe('pending');
    expect(order.payment_status).toBe('unpaid');
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
    expect(notifications.orderApproved).not.toHaveBeenCalled();
  });

  it('returns 404 when approving a missing order', async () => {
    repos.set(Order, {
      findOne: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    });

    await expect(service.approve(99, 7)).rejects.toMatchObject({
      response: { code: 'NOT_FOUND' },
    });
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('does not load the approved order when the notification write fails', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);
    notifications.orderApproved.mockRejectedValueOnce(
      new Error('notification write failed'),
    );

    await expect(service.approve(42, 7)).rejects.toThrow(
      'notification write failed',
    );
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('does not load the approved order when the activity write fails', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);
    activity.record.mockRejectedValueOnce(new Error('activity write failed'));

    await expect(service.approve(42, 7)).rejects.toThrow(
      'activity write failed',
    );
    expect(notifications.orderApproved).toHaveBeenCalledTimes(1);
    expect(staged.getById).not.toHaveBeenCalled();
  });

  function stageItems(items: Array<{ id: number; product_id: number; quantity: string }>) {
    repos.set(OrderItem, {
      find: vi.fn().mockResolvedValue(items),
    });
  }

  it('rejects a pending order, restores held stock, and stores the reason', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);
    stageItems([
      { id: 1, product_id: 8, quantity: '2' },
      { id: 2, product_id: 9, quantity: '1.5' },
    ]);

    await service.reject(42, 7, { reason: 'الكمية {reason}' });

    expect(order.status).toBe('cancelled');
    expect(order.cancel_reason).toBe('الكمية {reason}');
    expect(order.inventory_held).toBe(false);
    expect(products.restoreStockForOrder).toHaveBeenCalledTimes(1);
    expect(products.restoreStockForOrder).toHaveBeenCalledWith(
      expect.anything(),
      [
        { productId: 8, quantity: 2 },
        { productId: 9, quantity: 1.5 },
      ],
    );
    expect(staged.history.create).toHaveBeenCalledWith({
      order_id: 42,
      status: 'cancelled',
      changed_by: 7,
      note: null,
    });
    expect(notifications.orderRejected).toHaveBeenCalledTimes(1);
    expect(notifications.orderRejected).toHaveBeenCalledWith(
      expect.anything(),
      11,
      42,
      'الكمية {reason}',
    );
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.reject',
      'order',
      42,
    );
  });

  it('rejects a pending order without restoring stock when inventory is not held', async () => {
    const order = makeOrder({ inventory_held: false });
    const staged = stageOrder(order, cash);

    await service.reject(42, 7, { reason: 'غير متاح' });

    expect(order.status).toBe('cancelled');
    expect(order.inventory_held).toBe(false);
    expect(order.cancel_reason).toBe('غير متاح');
    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(notifications.orderRejected).toHaveBeenCalledTimes(1);
  });

  it.each(['confirmed', 'cancelled', 'delivered', 'preparing', 'ready', 'out_for_delivery'] as const)(
    'rejects rejection of a %s order with 409',
    async (status) => {
      const order = makeOrder({ status, cancel_reason: 'سابق' });
      const staged = stageOrder(order, cash);

      await expect(
        service.reject(42, 7, { reason: 'سبب جديد' }),
      ).rejects.toMatchObject({
        response: { code: 'INVALID_STATE_TRANSITION' },
      });
      expect(order.status).toBe(status);
      expect(order.cancel_reason).toBe('سابق');
      expect(products.restoreStockForOrder).not.toHaveBeenCalled();
      expect(staged.orderRepo.save).not.toHaveBeenCalled();
      expect(notifications.orderRejected).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
    },
  );

  it('returns 404 when rejecting a missing order', async () => {
    repos.set(Order, {
      findOne: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    });

    await expect(
      service.reject(99, 7, { reason: 'سبب' }),
    ).rejects.toMatchObject({
      response: { code: 'NOT_FOUND' },
    });
    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
  });

  it('does not save a rejection when stock restoration fails', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);
    stageItems([{ id: 1, product_id: 8, quantity: '1' }]);
    products.restoreStockForOrder.mockRejectedValueOnce(
      new Error('stock restore failed'),
    );

    await expect(service.reject(42, 7, { reason: 'سبب' })).rejects.toThrow(
      'stock restore failed',
    );
    expect(order.inventory_held).toBe(true);
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(notifications.orderRejected).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('does not load the rejected order when the notification write fails', async () => {
    const order = makeOrder({ inventory_held: false });
    const staged = stageOrder(order, cash);
    notifications.orderRejected.mockRejectedValueOnce(
      new Error('notification write failed'),
    );

    await expect(service.reject(42, 7, { reason: 'سبب' })).rejects.toThrow(
      'notification write failed',
    );
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('does not load the rejected order when the activity write fails', async () => {
    const order = makeOrder({ inventory_held: false });
    const staged = stageOrder(order, cash);
    activity.record.mockRejectedValueOnce(new Error('activity write failed'));

    await expect(service.reject(42, 7, { reason: 'سبب' })).rejects.toThrow(
      'activity write failed',
    );
    expect(notifications.orderRejected).toHaveBeenCalledTimes(1);
    expect(staged.getById).not.toHaveBeenCalled();
  });

  function stageRefunds() {
    const refunds = {
      create: vi.fn(),
      save: vi.fn(),
      find: vi.fn(),
    };
    repos.set(Refund, refunds);
    return refunds;
  }

  it('cancels a pending order, restores held stock, and stores the reason', async () => {
    const order = makeOrder({ payment_status: 'unpaid' });
    const staged = stageOrder(order, cash);
    const refunds = stageRefunds();
    stageItems([
      { id: 1, product_id: 8, quantity: '2' },
      { id: 2, product_id: 9, quantity: '1.5' },
    ]);

    await service.cancel(42, 7, { reason: 'الكمية {reason}' });

    expect(order.status).toBe('cancelled');
    expect(order.payment_status).toBe('unpaid');
    expect(order.cancel_reason).toBe('الكمية {reason}');
    expect(order.inventory_held).toBe(false);
    expect(products.restoreStockForOrder).toHaveBeenCalledTimes(1);
    expect(products.restoreStockForOrder).toHaveBeenCalledWith(
      expect.anything(),
      [
        { productId: 8, quantity: 2 },
        { productId: 9, quantity: 1.5 },
      ],
    );
    expect(staged.history.create).toHaveBeenCalledWith({
      order_id: 42,
      status: 'cancelled',
      changed_by: 7,
      note: null,
    });
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(notifications.orderCancelledByAdmin).toHaveBeenCalledTimes(1);
    expect(notifications.orderCancelledByAdmin).toHaveBeenCalledWith(
      expect.anything(),
      11,
      42,
      'الكمية {reason}',
    );
    expect(notifications.orderRejected).not.toHaveBeenCalled();
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.cancel',
      'order',
      42,
    );
    expect(refunds.save).not.toHaveBeenCalled();
    expect(refunds.create).not.toHaveBeenCalled();
  });

  it('cancels a confirmed paid order without changing payment status or creating a refund', async () => {
    const order = makeOrder({
      status: 'confirmed',
      payment_status: 'paid',
      inventory_held: true,
    });
    const staged = stageOrder(order, cash);
    const refunds = stageRefunds();
    stageItems([{ id: 1, product_id: 8, quantity: '1' }]);

    await service.cancel(42, 7, { reason: 'طلب العميل' });

    expect(order.status).toBe('cancelled');
    expect(order.payment_status).toBe('paid');
    expect(order.cancel_reason).toBe('طلب العميل');
    expect(order.inventory_held).toBe(false);
    expect(products.restoreStockForOrder).toHaveBeenCalledTimes(1);
    expect(staged.history.create).toHaveBeenCalledWith({
      order_id: 42,
      status: 'cancelled',
      changed_by: 7,
      note: null,
    });
    expect(notifications.orderCancelledByAdmin).toHaveBeenCalledWith(
      expect.anything(),
      11,
      42,
      'طلب العميل',
    );
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.cancel',
      'order',
      42,
    );
    expect(refunds.save).not.toHaveBeenCalled();
    expect(refunds.create).not.toHaveBeenCalled();
  });

  it('cancels a confirmed order without restoring stock when inventory is not held', async () => {
    const order = makeOrder({
      status: 'confirmed',
      payment_status: 'paid',
      inventory_held: false,
    });
    const staged = stageOrder(order, cash);
    const refunds = stageRefunds();

    await service.cancel(42, 7, { reason: 'غير متاح' });

    expect(order.status).toBe('cancelled');
    expect(order.payment_status).toBe('paid');
    expect(order.inventory_held).toBe(false);
    expect(order.cancel_reason).toBe('غير متاح');
    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(notifications.orderCancelledByAdmin).toHaveBeenCalledTimes(1);
    expect(refunds.save).not.toHaveBeenCalled();
  });

  it.each(['preparing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'] as const)(
    'rejects cancellation of a %s order with 409',
    async (status) => {
      const order = makeOrder({ status, cancel_reason: 'سابق', payment_status: 'paid' });
      const staged = stageOrder(order, cash);

      await expect(
        service.cancel(42, 7, { reason: 'سبب جديد' }),
      ).rejects.toMatchObject({
        response: {
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن إلغاء الطلب في هذه الحالة',
        },
      });
      expect(order.status).toBe(status);
      expect(order.payment_status).toBe('paid');
      expect(order.cancel_reason).toBe('سابق');
      expect(products.restoreStockForOrder).not.toHaveBeenCalled();
      expect(staged.orderRepo.save).not.toHaveBeenCalled();
      expect(notifications.orderCancelledByAdmin).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
    },
  );

  it.each(['pending', 'confirmed'] as const)(
    'rejects cancellation of a refunded %s order with 409',
    async (status) => {
      const order = makeOrder({ status, payment_status: 'refunded', inventory_held: true });
      const staged = stageOrder(order, cash);
      const refunds = stageRefunds();

      await expect(
        service.cancel(42, 7, { reason: 'سبب' }),
      ).rejects.toMatchObject({
        response: {
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن إلغاء الطلب في هذه الحالة',
        },
      });
      expect(order.status).toBe(status);
      expect(order.payment_status).toBe('refunded');
      expect(order.inventory_held).toBe(true);
      expect(products.restoreStockForOrder).not.toHaveBeenCalled();
      expect(staged.orderRepo.save).not.toHaveBeenCalled();
      expect(notifications.orderCancelledByAdmin).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
      expect(refunds.save).not.toHaveBeenCalled();
    },
  );

  it('returns 404 when cancelling a missing order', async () => {
    repos.set(Order, {
      findOne: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    });

    await expect(
      service.cancel(99, 7, { reason: 'سبب' }),
    ).rejects.toMatchObject({
      response: { code: 'NOT_FOUND' },
    });
    expect(products.restoreStockForOrder).not.toHaveBeenCalled();
    expect(notifications.orderCancelledByAdmin).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('does not save a cancellation when stock restoration fails', async () => {
    const order = makeOrder();
    const staged = stageOrder(order, cash);
    stageItems([{ id: 1, product_id: 8, quantity: '1' }]);
    products.restoreStockForOrder.mockRejectedValueOnce(
      new Error('stock restore failed'),
    );

    await expect(service.cancel(42, 7, { reason: 'سبب' })).rejects.toThrow(
      'stock restore failed',
    );
    expect(order.inventory_held).toBe(true);
    expect(order.status).toBe('pending');
    expect(order.payment_status).toBe('unpaid');
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(notifications.orderCancelledByAdmin).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('does not load the cancelled order when the notification write fails', async () => {
    const order = makeOrder({ inventory_held: false });
    const staged = stageOrder(order, cash);
    notifications.orderCancelledByAdmin.mockRejectedValueOnce(
      new Error('notification write failed'),
    );

    await expect(service.cancel(42, 7, { reason: 'سبب' })).rejects.toThrow(
      'notification write failed',
    );
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('does not load the cancelled order when the activity write fails', async () => {
    const order = makeOrder({ inventory_held: false });
    const staged = stageOrder(order, cash);
    activity.record.mockRejectedValueOnce(new Error('activity write failed'));

    await expect(service.cancel(42, 7, { reason: 'سبب' })).rejects.toThrow(
      'activity write failed',
    );
    expect(notifications.orderCancelledByAdmin).toHaveBeenCalledTimes(1);
    expect(staged.getById).not.toHaveBeenCalled();
  });

  function stageShipment(
    detail: { tracking_number: string | null; shipping_company_name?: string | null } | null,
  ) {
    const shipping = {
      findOne: vi.fn().mockResolvedValue(detail),
    };
    repos.set(OrderShippingDetail, shipping);
    return shipping;
  }

  it.each([
    ['preparing', 'confirmed'],
    ['ready', 'preparing'],
    ['delivered', 'out_for_delivery'],
  ] as const)('moves %s from %s and keeps an unpaid cash order eligible', async (next, current) => {
    const order = makeOrder({
      status: current,
      payment_status: 'unpaid',
      is_scheduled: true,
      is_gift: true,
      order_type: 'event',
    });
    const staged = stageOrder(order, cash);

    const result = await service.updateStatus(42, 7, { status: next, note: '  ملاحظة  ' });

    expect(result).toBe(staged.loaded);
    expect(staged.orderRepo.findOne).toHaveBeenCalledWith({
      where: { id: 42 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(order.status).toBe(next);
    expect(order.payment_status).toBe('unpaid');
    expect(staged.history.create).toHaveBeenCalledWith({
      order_id: 42,
      status: next,
      changed_by: 7,
      note: '  ملاحظة  ',
    });
    expect(notifications.orderFulfillmentChanged).toHaveBeenCalledWith(
      expect.anything(),
      11,
      42,
      next,
    );
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.status.update',
      'order',
      42,
    );
  });

  it('moves a ready shipping order to out_for_delivery when tracking is stored', async () => {
    const order = makeOrder({
      order_type: 'shipping',
      status: 'ready',
      payment_status: 'paid',
    });
    const staged = stageOrder(order, cash);
    const shipping = stageShipment({
      tracking_number: ' TRK-1 ',
      shipping_company_name: null,
    });

    await service.updateStatus(42, 7, { status: 'out_for_delivery' });

    expect(shipping.findOne).toHaveBeenCalledWith({ where: { order_id: 42 } });
    expect(order.status).toBe('out_for_delivery');
    expect(staged.history.create).toHaveBeenCalledWith({
      order_id: 42,
      status: 'out_for_delivery',
      changed_by: 7,
      note: null,
    });
    expect(notifications.orderFulfillmentChanged).toHaveBeenCalledTimes(1);
  });

  it.each(['regular', 'event'] as const)(
    'moves a ready %s order to out_for_delivery without a shipment row',
    async (orderType) => {
      const order = makeOrder({
        order_type: orderType,
        status: 'ready',
        payment_status: 'paid',
        is_gift: orderType === 'regular',
        is_scheduled: orderType === 'regular',
      });
      const staged = stageOrder(order, cash);
      const shipping = stageShipment(null);

      await service.updateStatus(42, 7, { status: 'out_for_delivery' });

      expect(shipping.findOne).not.toHaveBeenCalled();
      expect(order.status).toBe('out_for_delivery');
      expect(staged.history.save).toHaveBeenCalledTimes(1);
      expect(notifications.orderFulfillmentChanged).toHaveBeenCalledTimes(1);
      expect(activity.record).toHaveBeenCalledWith(
        expect.anything(),
        7,
        'order.status.update',
        'order',
        42,
      );
    },
  );

  it('persists an empty note and does not replace an omitted note with one', async () => {
    const order = makeOrder({ status: 'confirmed' });
    const staged = stageOrder(order, cash);

    await service.updateStatus(42, 7, { status: 'preparing', note: '' });

    expect(staged.history.create).toHaveBeenCalledWith(
      expect.objectContaining({ note: '' }),
    );
  });

  it.each([
    ['pending to preparing', { status: 'pending' as const }, 'preparing'],
    ['a skipped step', { status: 'confirmed' as const }, 'ready'],
    ['the current status', { status: 'preparing' as const }, 'preparing'],
    ['cancelled', { status: 'cancelled' as const }, 'preparing'],
    ['delivered', { status: 'delivered' as const }, 'preparing'],
  ] as const)('rejects %s with 409 and writes nothing', async (_label, overrides, requested) => {
    const order = makeOrder(overrides);
    const staged = stageOrder(order, cash);

    await expect(
      service.updateStatus(42, 7, { status: requested }),
    ).rejects.toMatchObject({
      response: {
        code: 'INVALID_STATE_TRANSITION',
        message: 'لا يمكن تغيير حالة الطلب في هذه الحالة',
      },
    });
    expect(order.status).toBe(overrides.status);
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(notifications.orderFulfillmentChanged).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('rejects a legal next step when payment is refunded', async () => {
    const order = makeOrder({ status: 'confirmed', payment_status: 'refunded' });
    const staged = stageOrder(order, cash);

    await expect(
      service.updateStatus(42, 7, { status: 'preparing' }),
    ).rejects.toMatchObject({
      response: {
        code: 'INVALID_STATE_TRANSITION',
        message: 'لا يمكن تغيير حالة طلب تم استرداد مبلغه',
      },
    });
    expect(order.status).toBe('confirmed');
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(notifications.orderFulfillmentChanged).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', null],
    ['blank', { tracking_number: '', shipping_company_name: 'بريد' }],
    ['company only', { tracking_number: null, shipping_company_name: 'بريد' }],
  ] as const)(
    'rejects out_for_delivery for a shipping order when the shipment is %s',
    async (_label, detail) => {
      const order = makeOrder({ order_type: 'shipping', status: 'ready' });
      const staged = stageOrder(order, cash);
      stageShipment(detail);

      await expect(
        service.updateStatus(42, 7, { status: 'out_for_delivery' }),
      ).rejects.toMatchObject({
        response: {
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن إخراج الطلب للتوصيل قبل تسجيل رقم التتبع',
        },
      });
      expect(order.status).toBe('ready');
      expect(staged.orderRepo.save).not.toHaveBeenCalled();
      expect(notifications.orderFulfillmentChanged).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
    },
  );

  it('returns 404 when the locked order is missing for a status change', async () => {
    repos.set(Order, {
      findOne: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    });

    await expect(
      service.updateStatus(99, 7, { status: 'preparing' }),
    ).rejects.toMatchObject({ response: { code: 'NOT_FOUND' } });
    expect(notifications.orderFulfillmentChanged).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('does not load the order when the status notification fails', async () => {
    const order = makeOrder({ status: 'confirmed' });
    const staged = stageOrder(order, cash);
    notifications.orderFulfillmentChanged.mockRejectedValueOnce(
      new Error('notification write failed'),
    );

    await expect(
      service.updateStatus(42, 7, { status: 'preparing' }),
    ).rejects.toThrow('notification write failed');
    expect(staged.history.save).toHaveBeenCalledTimes(1);
    expect(activity.record).not.toHaveBeenCalled();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('does not load the order when the status activity write fails', async () => {
    const order = makeOrder({ status: 'confirmed' });
    const staged = stageOrder(order, cash);
    activity.record.mockRejectedValueOnce(new Error('activity write failed'));

    await expect(
      service.updateStatus(42, 7, { status: 'preparing' }),
    ).rejects.toThrow('activity write failed');
    expect(notifications.orderFulfillmentChanged).toHaveBeenCalledTimes(1);
    expect(staged.getById).not.toHaveBeenCalled();
  });

  function shippingDetail(
    overrides: Partial<OrderShippingDetail> = {},
  ): OrderShippingDetail {
    return {
      order_id: 42,
      shipping_country_id: 6,
      shipping_city_id: null,
      recipient_city: 'عمّان',
      recipient_name: 'هدى',
      recipient_phone: '+962790000000',
      recipient_address: 'شارع الملك',
      preferred_send_date: '2026-12-03',
      shipping_notes: 'عند الاستلام',
      shipping_company_name: 'بريد',
      tracking_number: null,
      ...overrides,
    } as OrderShippingDetail;
  }

  function stageShippingOrder(order: Order, detail: OrderShippingDetail | null) {
    const staged = stageOrder(order, cash);
    const shipping = {
      findOne: vi.fn().mockResolvedValue(detail),
      save: vi.fn(async (entity: OrderShippingDetail) => entity),
    };
    repos.set(OrderShippingDetail, shipping);
    return { ...staged, shipping };
  }

  function expectNoNotification() {
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
    expect(notifications.orderApproved).not.toHaveBeenCalled();
    expect(notifications.orderRejected).not.toHaveBeenCalled();
    expect(notifications.orderFulfillmentChanged).not.toHaveBeenCalled();
  }

  it('records tracking on a shipping order and leaves status and recipients unchanged', async () => {
    const order = makeOrder({
      order_type: 'shipping',
      status: 'preparing',
      payment_status: 'paid',
    });
    const detail = shippingDetail({ tracking_number: 'OLD-1' });
    const staged = stageShippingOrder(order, detail);

    const result = await service.setShipment(42, 7, {
      tracking_number: 'TRK-9',
      shipping_company_name: 'أرامكس',
    });

    expect(result).toBe(staged.loaded);
    expect(staged.orderRepo.findOne).toHaveBeenCalledWith({
      where: { id: 42 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(staged.shipping.findOne).toHaveBeenCalledWith({
      where: { order_id: 42 },
    });
    expect(detail.tracking_number).toBe('TRK-9');
    expect(detail.shipping_company_name).toBe('أرامكس');
    expect(detail.recipient_name).toBe('هدى');
    expect(detail.recipient_phone).toBe('+962790000000');
    expect(detail.recipient_city).toBe('عمّان');
    expect(detail.recipient_address).toBe('شارع الملك');
    expect(detail.preferred_send_date).toBe('2026-12-03');
    expect(detail.shipping_notes).toBe('عند الاستلام');
    expect(order.status).toBe('preparing');
    expect(order.payment_status).toBe('paid');
    expect(order.delivery_responsible_note).toBe('عند الباب');
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
    expect(staged.history.save).not.toHaveBeenCalled();
    expect(staged.shipping.save).toHaveBeenCalledWith(detail);
    expect(activity.record).toHaveBeenCalledTimes(1);
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'order.shipment.update',
      'order',
      42,
    );
    expectNoNotification();
  });

  it('always replaces the tracking number', async () => {
    const order = makeOrder({ order_type: 'shipping', status: 'ready' });
    const detail = shippingDetail({ tracking_number: 'OLD-1' });
    stageShippingOrder(order, detail);

    await service.setShipment(42, 7, { tracking_number: 'NEW-2' });

    expect(detail.tracking_number).toBe('NEW-2');
  });

  it('preserves the company name when the property is omitted', async () => {
    const order = makeOrder({ order_type: 'shipping' });
    const detail = shippingDetail({ shipping_company_name: 'بريد' });
    stageShippingOrder(order, detail);

    await service.setShipment(42, 7, { tracking_number: 'TRK-1' });

    expect(detail.shipping_company_name).toBe('بريد');
  });

  it('clears the company name when the property is null', async () => {
    const order = makeOrder({ order_type: 'shipping' });
    const detail = shippingDetail({ shipping_company_name: 'بريد' });
    stageShippingOrder(order, detail);

    await service.setShipment(42, 7, {
      tracking_number: 'TRK-1',
      shipping_company_name: null,
    });

    expect(detail.shipping_company_name).toBeNull();
  });

  it('stores an empty company name unchanged', async () => {
    const order = makeOrder({ order_type: 'shipping' });
    const detail = shippingDetail({ shipping_company_name: 'بريد' });
    stageShippingOrder(order, detail);

    await service.setShipment(42, 7, {
      tracking_number: 'TRK-1',
      shipping_company_name: '',
    });

    expect(detail.shipping_company_name).toBe('');
  });

  it('stores a company name string unchanged', async () => {
    const order = makeOrder({ order_type: 'shipping' });
    const detail = shippingDetail({ shipping_company_name: 'بريد' });
    stageShippingOrder(order, detail);

    await service.setShipment(42, 7, {
      tracking_number: ' TRK-1 ',
      shipping_company_name: '  أرامكس  ',
    });

    expect(detail.tracking_number).toBe(' TRK-1 ');
    expect(detail.shipping_company_name).toBe('  أرامكس  ');
  });

  it.each([
    'pending',
    'confirmed',
    'preparing',
    'ready',
    'out_for_delivery',
    'delivered',
    'cancelled',
  ] as const)('records shipment without changing status %s', async (status) => {
    const order = makeOrder({ order_type: 'shipping', status });
    const detail = shippingDetail();
    const staged = stageShippingOrder(order, detail);

    await service.setShipment(42, 7, { tracking_number: 'TRK-1' });

    expect(order.status).toBe(status);
    expect(staged.orderRepo.save).not.toHaveBeenCalled();
  });

  it('returns 404 when the order does not exist', async () => {
    repos.set(Order, {
      findOne: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    });
    const shipping = {
      findOne: vi.fn(),
      save: vi.fn(),
    };
    repos.set(OrderShippingDetail, shipping);

    await expect(
      service.setShipment(99, 7, { tracking_number: 'TRK-1' }),
    ).rejects.toMatchObject({
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
    expect(shipping.findOne).not.toHaveBeenCalled();
    expect(shipping.save).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
    expectNoNotification();
  });

  it.each(['regular', 'event'] as const)(
    'rejects a %s order with 409 and the approved Arabic message',
    async (orderType) => {
      const order = makeOrder({ order_type: orderType, status: 'ready' });
      const staged = stageShippingOrder(order, shippingDetail());

      await expect(
        service.setShipment(42, 7, { tracking_number: 'TRK-1' }),
      ).rejects.toMatchObject({
        response: {
          code: 'INVALID_STATE_TRANSITION',
          message: 'لا يمكن تسجيل بيانات الشحنة لهذا النوع من الطلبات.',
        },
      });
      expect(order.status).toBe('ready');
      expect(staged.shipping.findOne).not.toHaveBeenCalled();
      expect(staged.shipping.save).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
      expectNoNotification();
      expect(staged.getById).not.toHaveBeenCalled();
    },
  );

  it('returns 404 when the shipping-details row is missing and does not create one', async () => {
    const order = makeOrder({ order_type: 'shipping' });
    const staged = stageShippingOrder(order, null);

    await expect(
      service.setShipment(42, 7, { tracking_number: 'TRK-1' }),
    ).rejects.toMatchObject({
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
    expect(staged.shipping.save).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
    expectNoNotification();
    expect(staged.getById).not.toHaveBeenCalled();
  });

  it('does not load the order when the shipment activity write fails', async () => {
    const order = makeOrder({ order_type: 'shipping' });
    const detail = shippingDetail();
    const staged = stageShippingOrder(order, detail);
    activity.record.mockRejectedValueOnce(new Error('activity write failed'));

    await expect(
      service.setShipment(42, 7, { tracking_number: 'TRK-1' }),
    ).rejects.toThrow('activity write failed');
    expect(staged.shipping.save).toHaveBeenCalledTimes(1);
    expect(staged.getById).not.toHaveBeenCalled();
    expectNoNotification();
  });

  function recordedRefund() {
    return {
      id: 80,
      order_id: 42,
      subscription_id: null,
      amount: '5.00',
      reason: 'استرداد جزئي',
      recorded_by: 7,
      recorded_at: new Date('2026-12-02T12:00:00.000Z'),
    };
  }

  it('records a refund with a pessimistic lock, activity, and string ids', async () => {
    const order = makeOrder({ status: 'confirmed', payment_status: 'paid' });
    const orderRepo = {
      findOne: vi.fn().mockResolvedValue(order),
      save: vi.fn(),
    };
    repos.set(Order, orderRepo);
    const refund = recordedRefund();
    orderRefunds.record.mockResolvedValue(refund);

    const result = await service.recordRefund(42, 7, {
      amount: 5,
      reason: 'استرداد جزئي',
    });

    expect(orderRepo.findOne).toHaveBeenCalledWith({
      where: { id: 42 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(orderRefunds.record).toHaveBeenCalledWith(
      expect.anything(),
      order,
      7,
      '5.00',
      'استرداد جزئي',
    );
    expect(activity.record).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'refund.create',
      'refund',
      80,
    );
    expect(notifications.orderConfirmed).not.toHaveBeenCalled();
    expect(notifications.orderApproved).not.toHaveBeenCalled();
    expect(notifications.orderRejected).not.toHaveBeenCalled();
    expect(notifications.orderCancelledByAdmin).not.toHaveBeenCalled();
    expect(notifications.orderFulfillmentChanged).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: '80',
      order_id: '42',
      subscription_id: null,
      amount: 5,
      reason: 'استرداد جزئي',
      recorded_by: '7',
      recorded_at: '2026-12-02T12:00:00.000Z',
    });
  });

  it('returns 404 when refunding a missing order', async () => {
    repos.set(Order, { findOne: vi.fn().mockResolvedValue(null) });

    await expect(
      service.recordRefund(99, 7, { amount: 5, reason: 'سبب' }),
    ).rejects.toMatchObject({
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
    expect(orderRefunds.record).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('rejects a whitespace-only refund reason with 422', async () => {
    await expect(
      service.recordRefund(42, 7, { amount: 5, reason: '   ' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      service.recordRefund(42, 7, { amount: 5, reason: '   ' }),
    ).rejects.toMatchObject({
      response: { code: 'VALIDATION_ERROR', message: 'سبب الاسترداد مطلوب' },
    });
    expect(orderRefunds.record).not.toHaveBeenCalled();
  });

  it('does not insert activity when the refund service fails', async () => {
    const order = makeOrder({ status: 'confirmed', payment_status: 'paid' });
    repos.set(Order, { findOne: vi.fn().mockResolvedValue(order) });
    orderRefunds.record.mockRejectedValueOnce(
      new ConflictException({
        code: 'CONFLICT',
        message: 'مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي',
      }),
    );

    await expect(
      service.recordRefund(42, 7, { amount: 20, reason: 'سبب' }),
    ).rejects.toMatchObject({
      response: { code: 'CONFLICT' },
    });
    expect(activity.record).not.toHaveBeenCalled();
    expect(notifications.orderCancelledByAdmin).not.toHaveBeenCalled();
  });
});
