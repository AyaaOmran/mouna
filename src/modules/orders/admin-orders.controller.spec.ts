import { NotFoundException, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createValidationPipe } from '../../common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { UserPermission } from '../identity/entities/user-permission.entity.js';
import {
  User,
  UserRole,
  UserStatus,
} from '../identity/entities/user.entity.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { AdminOrdersService } from './admin-orders.service.js';

const secret = '0123456789abcdef0123456789abcdef';

describe('AdminOrdersController', () => {
  let app: INestApplication;
  const list = vi.fn().mockResolvedValue({
    data: [],
    meta: { page: 1, limit: 20, total: 0, total_pages: 0 },
  });
  const getById = vi.fn().mockResolvedValue({ id: '42' });
  const update = vi.fn().mockResolvedValue({ id: '42' });
  const approve = vi.fn().mockResolvedValue({ id: '42', status: 'confirmed' });
  const reject = vi.fn().mockResolvedValue({ id: '42', status: 'cancelled' });
  const cancel = vi.fn().mockResolvedValue({ id: '42', status: 'cancelled' });
  const updateStatus = vi.fn().mockResolvedValue({ id: '42', status: 'preparing' });
  const setShipment = vi.fn().mockResolvedValue({ id: '42', order_type: 'shipping' });
  const recordRefund = vi.fn().mockResolvedValue({
    id: '80',
    order_id: '42',
    subscription_id: null,
    amount: 5,
    reason: 'استرداد',
    recorded_by: '5',
    recorded_at: '2026-12-02T12:00:00.000Z',
  });
  const tokens = new JwtService();

  beforeAll(async () => {
    const users = new Map<number, User>([
      [
        1,
        { id: 1, role: UserRole.CUSTOMER, status: UserStatus.ACTIVE } as User,
      ],
      [2, { id: 2, role: UserRole.ADMIN, status: UserStatus.ACTIVE } as User],
      [3, { id: 3, role: UserRole.ADMIN, status: UserStatus.ACTIVE } as User],
      [
        4,
        {
          id: 4,
          role: UserRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
        } as User,
      ],
      [5, { id: 5, role: UserRole.ADMIN, status: UserStatus.ACTIVE } as User],
      [6, { id: 6, role: UserRole.ADMIN, status: UserStatus.ACTIVE } as User],
      [7, { id: 7, role: UserRole.ADMIN, status: UserStatus.ACTIVE } as User],
      [8, { id: 8, role: UserRole.ADMIN, status: UserStatus.ACTIVE } as User],
    ]);
    const assigned = new Map<number, string[]>([
      [3, ['orders.view']],
      [5, ['orders.manage_payment_shipping']],
      [6, ['orders.accept_reject']],
      [7, ['orders.update_status']],
      [8, ['orders.cancel']],
    ]);
    const module = await Test.createTestingModule({
      controllers: [AdminOrdersController],
      providers: [
        { provide: AdminOrdersService, useValue: { list, getById, update, approve, reject, cancel, updateStatus, setShipment, recordRefund } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
        { provide: JwtService, useValue: tokens },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (key: string) => {
              if (key === 'JWT_ACCESS_SECRET') return secret;
              throw new Error(key);
            },
          },
        },
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: vi.fn(
              async ({ where }: { where: { id: number } }) =>
                users.get(where.id) ?? null,
            ),
          },
        },
        {
          provide: getRepositoryToken(UserPermission),
          useValue: {
            find: vi.fn(async ({ where }: { where: { user_id: number } }) =>
              (assigned.get(where.user_id) ?? []).map((key) => ({
                permission: { key },
              })),
            ),
          },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    list.mockClear();
    getById.mockClear();
    update.mockClear();
    approve.mockClear();
    reject.mockClear();
    cancel.mockClear();
    updateStatus.mockClear();
    setShipment.mockClear();
    recordRefund.mockClear();
  });

  function bearer(userId: number) {
    return {
      Authorization: `Bearer ${tokens.sign({ sub: userId }, { secret, algorithm: 'HS256' })}`,
    };
  }

  it('returns 401 when the request has no token', async () => {
    const response = await request(app.getHttpServer())
      .get('/admin/orders')
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(list).not.toHaveBeenCalled();
  });

  it('returns 403 for an authenticated user without orders.view', async () => {
    await request(app.getHttpServer())
      .get('/admin/orders')
      .set(bearer(1))
      .expect(403);
    const response = await request(app.getHttpServer())
      .get('/admin/orders')
      .set(bearer(2))
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(list).not.toHaveBeenCalled();
  });

  it('returns the default page for orders.view and for super admin', async () => {
    await request(app.getHttpServer())
      .get('/admin/orders')
      .set(bearer(3))
      .expect(200);
    await request(app.getHttpServer())
      .get('/admin/orders/42')
      .set(bearer(4))
      .expect(200);

    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 20, sort: 'created_at_desc' }),
    );
    expect(getById).toHaveBeenCalledWith(42);
  });

  it('rejects a limit above 100 and a sort outside the allowlist', async () => {
    const limit = await request(app.getHttpServer())
      .get('/admin/orders?limit=101')
      .set(bearer(3))
      .expect(422);
    const sort = await request(app.getHttpServer())
      .get('/admin/orders?sort=id;drop')
      .set(bearer(3))
      .expect(422);

    expect(limit.body.error.code).toBe('VALIDATION_ERROR');
    expect(sort.body.error.code).toBe('VALIDATION_ERROR');
    expect(list).not.toHaveBeenCalled();
  });

  it('parses every documented list filter', async () => {
    await request(app.getHttpServer())
      .get(
        '/admin/orders?status=pending&payment_status=paid&order_type=event&grandma_id=4&customer_id=9&is_scheduled=false&is_gift=true&date_from=2026-03-01&date_to=2026-03-01&sort=delivery_date&page=2&limit=5',
      )
      .set(bearer(3))
      .expect(200);

    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'pending',
        payment_status: 'paid',
        order_type: 'event',
        grandma_id: 4,
        customer_id: 9,
        is_scheduled: false,
        is_gift: true,
        date_from: '2026-03-01',
        date_to: '2026-03-01',
        sort: 'delivery_date',
        page: 2,
        limit: 5,
      }),
    );
  });

  it('returns 422 for an invalid order id and 404 when the order is missing', async () => {
    const invalid = await request(app.getHttpServer())
      .get('/admin/orders/nope')
      .set(bearer(3))
      .expect(422);
    getById.mockRejectedValueOnce(
      new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' }),
    );
    const missing = await request(app.getHttpServer())
      .get('/admin/orders/99')
      .set(bearer(3))
      .expect(404);

    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 401 when a patch has no token', async () => {
    const response = await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .send({ payment_status: 'paid' })
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(update).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller lacks orders.manage_payment_shipping', async () => {
    const response = await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(3))
      .send({ payment_status: 'paid' })
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects an empty patch and an unsupported payment status', async () => {
    const empty = await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(5))
      .send({})
      .expect(422);
    const payment = await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(5))
      .send({ payment_status: 'unpaid' })
      .expect(422);
    const extra = await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(5))
      .send({ status: 'confirmed' })
      .expect(422);

    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(payment.body.error.code).toBe('VALIDATION_ERROR');
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    expect(update).not.toHaveBeenCalled();
  });

  it('accepts a note-only patch, including null and an empty string', async () => {
    await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(5))
      .send({ delivery_responsible_note: 'عند الباب' })
      .expect(200);
    await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(5))
      .send({ delivery_responsible_note: null })
      .expect(200);
    await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(5))
      .send({ delivery_responsible_note: '' })
      .expect(200);

    expect(update).toHaveBeenNthCalledWith(
      1,
      42,
      5,
      expect.objectContaining({ delivery_responsible_note: 'عند الباب' }),
    );
    expect(update).toHaveBeenNthCalledWith(
      2,
      42,
      5,
      expect.objectContaining({ delivery_responsible_note: null }),
    );
    expect(update).toHaveBeenNthCalledWith(
      3,
      42,
      5,
      expect.objectContaining({ delivery_responsible_note: '' }),
    );
    expect(update.mock.calls[0][2].payment_status).toBeUndefined();
  });

  it('accepts a payment-only patch and rejects an invalid order id', async () => {
    await request(app.getHttpServer())
      .patch('/admin/orders/42')
      .set(bearer(5))
      .send({ payment_status: 'paid' })
      .expect(200);
    const invalid = await request(app.getHttpServer())
      .patch('/admin/orders/nope')
      .set(bearer(5))
      .send({ payment_status: 'paid' })
      .expect(422);

    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      42,
      5,
      expect.objectContaining({ payment_status: 'paid' }),
    );
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 401 when approval has no token', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/orders/42/approve')
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(approve).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller lacks orders.accept_reject', async () => {
    const viewOnly = await request(app.getHttpServer())
      .post('/admin/orders/42/approve')
      .set(bearer(3))
      .expect(403);
    const paymentOnly = await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .set(bearer(5))
      .send({ reason: 'سبب' })
      .expect(403);

    expect(viewOnly.body.error.code).toBe('FORBIDDEN');
    expect(paymentOnly.body.error.code).toBe('FORBIDDEN');
    expect(approve).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();
  });

  it('approves with the admin actor and rejects an invalid order id', async () => {
    await request(app.getHttpServer())
      .post('/admin/orders/42/approve')
      .set(bearer(6))
      .expect(200);
    const invalid = await request(app.getHttpServer())
      .post('/admin/orders/nope/approve')
      .set(bearer(6))
      .expect(422);

    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve).toHaveBeenCalledWith(42, 6);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 when the order to approve does not exist', async () => {
    approve.mockRejectedValueOnce(
      new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' }),
    );

    const response = await request(app.getHttpServer())
      .post('/admin/orders/99/approve')
      .set(bearer(6))
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 401 when rejection has no token', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .send({ reason: 'سبب' })
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(reject).not.toHaveBeenCalled();
  });

  it('rejects a pending order when the reason is valid', async () => {
    await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .set(bearer(6))
      .send({ reason: 'الكمية غير متوفرة' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .set(bearer(4))
      .send({ reason: 'أ'.repeat(1000) })
      .expect(200);

    expect(reject).toHaveBeenNthCalledWith(1, 42, 6, {
      reason: 'الكمية غير متوفرة',
    });
    expect(reject).toHaveBeenNthCalledWith(2, 42, 4, {
      reason: 'أ'.repeat(1000),
    });
  });

  it('returns 422 for a missing, empty, too-long, or extra rejection field', async () => {
    const missing = await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .set(bearer(6))
      .send({})
      .expect(422);
    const empty = await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .set(bearer(6))
      .send({ reason: '' })
      .expect(422);
    const tooLong = await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .set(bearer(6))
      .send({ reason: 'أ'.repeat(1001) })
      .expect(422);
    const extra = await request(app.getHttpServer())
      .post('/admin/orders/42/reject')
      .set(bearer(6))
      .send({ reason: 'سبب', note: 'زيادة' })
      .expect(422);
    const invalidId = await request(app.getHttpServer())
      .post('/admin/orders/nope/reject')
      .set(bearer(6))
      .send({ reason: 'سبب' })
      .expect(422);

    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidId.body.error.code).toBe('VALIDATION_ERROR');
    expect(reject).not.toHaveBeenCalled();
  });

  it('returns 404 when the order to reject does not exist', async () => {
    reject.mockRejectedValueOnce(
      new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' }),
    );

    const response = await request(app.getHttpServer())
      .post('/admin/orders/99/reject')
      .set(bearer(6))
      .send({ reason: 'سبب' })
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 401 when cancellation has no token', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .send({ reason: 'سبب' })
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller lacks orders.cancel', async () => {
    const viewOnly = await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(3))
      .send({ reason: 'سبب' })
      .expect(403);
    const acceptReject = await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(6))
      .send({ reason: 'سبب' })
      .expect(403);

    expect(viewOnly.body.error.code).toBe('FORBIDDEN');
    expect(acceptReject.body.error.code).toBe('FORBIDDEN');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('cancels with the admin actor when the reason is valid', async () => {
    await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(8))
      .send({ reason: 'تم إلغاء الطلب' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(4))
      .send({ reason: 'أ'.repeat(1000) })
      .expect(200);

    expect(cancel).toHaveBeenNthCalledWith(1, 42, 8, {
      reason: 'تم إلغاء الطلب',
    });
    expect(cancel).toHaveBeenNthCalledWith(2, 42, 4, {
      reason: 'أ'.repeat(1000),
    });
  });

  it('returns 422 for a missing, empty, too-long, or extra cancellation field', async () => {
    const missing = await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(8))
      .send({})
      .expect(422);
    const empty = await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(8))
      .send({ reason: '' })
      .expect(422);
    const tooLong = await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(8))
      .send({ reason: 'أ'.repeat(1001) })
      .expect(422);
    const extra = await request(app.getHttpServer())
      .post('/admin/orders/42/cancel')
      .set(bearer(8))
      .send({ reason: 'سبب', note: 'زيادة' })
      .expect(422);
    const invalidId = await request(app.getHttpServer())
      .post('/admin/orders/nope/cancel')
      .set(bearer(8))
      .send({ reason: 'سبب' })
      .expect(422);

    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidId.body.error.code).toBe('VALIDATION_ERROR');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('returns 401 when a status change has no token', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .send({ status: 'preparing' })
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller lacks orders.update_status', async () => {
    const viewOnly = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(3))
      .send({ status: 'preparing' })
      .expect(403);
    const acceptOnly = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(6))
      .send({ status: 'preparing' })
      .expect(403);

    expect(viewOnly.body.error.code).toBe('FORBIDDEN');
    expect(acceptOnly.body.error.code).toBe('FORBIDDEN');
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it('accepts an omitted note, an empty note, and a note at the maximum length', async () => {
    const note = 'أ'.repeat(1000);
    await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(7))
      .send({ status: 'preparing' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(7))
      .send({ status: 'ready', note: '' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(4))
      .send({ status: 'out_for_delivery', note })
      .expect(200);

    expect(updateStatus).toHaveBeenNthCalledWith(1, 42, 7, { status: 'preparing' });
    expect(updateStatus.mock.calls[0][2].note).toBeUndefined();
    expect(updateStatus).toHaveBeenNthCalledWith(2, 42, 7, {
      status: 'ready',
      note: '',
    });
    expect(updateStatus).toHaveBeenNthCalledWith(3, 42, 4, {
      status: 'out_for_delivery',
      note,
    });
  });

  it('returns 422 for a missing, unsupported, empty, too-long, or extra status body', async () => {
    const missing = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(7))
      .send({ note: 'ملاحظة' })
      .expect(422);
    const empty = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(7))
      .send({})
      .expect(422);
    const unsupported = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(7))
      .send({ status: 'confirmed' })
      .expect(422);
    const tooLong = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(7))
      .send({ status: 'preparing', note: 'أ'.repeat(1001) })
      .expect(422);
    const extra = await request(app.getHttpServer())
      .post('/admin/orders/42/status')
      .set(bearer(7))
      .send({ status: 'preparing', tracking_number: 'TRK-1' })
      .expect(422);
    const invalidId = await request(app.getHttpServer())
      .post('/admin/orders/nope/status')
      .set(bearer(7))
      .send({ status: 'preparing' })
      .expect(422);

    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(unsupported.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidId.body.error.code).toBe('VALIDATION_ERROR');
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it('returns 404 when the order to update does not exist', async () => {
    updateStatus.mockRejectedValueOnce(
      new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' }),
    );

    const response = await request(app.getHttpServer())
      .post('/admin/orders/99/status')
      .set(bearer(7))
      .send({ status: 'preparing' })
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 401 when a shipment update has no token', async () => {
    const response = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .send({ tracking_number: 'TRK-1' })
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(setShipment).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller lacks orders.manage_payment_shipping', async () => {
    const viewOnly = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(3))
      .send({ tracking_number: 'TRK-1' })
      .expect(403);
    const statusOnly = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(7))
      .send({ tracking_number: 'TRK-1' })
      .expect(403);

    expect(viewOnly.body.error.code).toBe('FORBIDDEN');
    expect(statusOnly.body.error.code).toBe('FORBIDDEN');
    expect(setShipment).not.toHaveBeenCalled();
  });

  it('forwards the admin actor and omitted, null, and empty company names', async () => {
    await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: 'TRK-1' })
      .expect(200);
    await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: 'TRK-2', shipping_company_name: null })
      .expect(200);
    await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(4))
      .send({ tracking_number: 'TRK-3', shipping_company_name: '' })
      .expect(200);
    await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: ' TRK-4 ', shipping_company_name: '  بريد  ' })
      .expect(200);

    expect(setShipment).toHaveBeenNthCalledWith(1, 42, 5, {
      tracking_number: 'TRK-1',
    });
    expect(setShipment.mock.calls[0][2].shipping_company_name).toBeUndefined();
    expect(setShipment).toHaveBeenNthCalledWith(2, 42, 5, {
      tracking_number: 'TRK-2',
      shipping_company_name: null,
    });
    expect(setShipment).toHaveBeenNthCalledWith(3, 42, 4, {
      tracking_number: 'TRK-3',
      shipping_company_name: '',
    });
    expect(setShipment).toHaveBeenNthCalledWith(4, 42, 5, {
      tracking_number: ' TRK-4 ',
      shipping_company_name: '  بريد  ',
    });
  });

  it('returns 422 for a missing, empty, too-long, or extra shipment field', async () => {
    const missing = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({})
      .expect(422);
    const empty = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: '' })
      .expect(422);
    const tooLongTracking = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: 'A'.repeat(101) })
      .expect(422);
    const tooLongCompany = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: 'TRK-1', shipping_company_name: 'أ'.repeat(101) })
      .expect(422);
    const extra = await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: 'TRK-1', note: 'زيادة' })
      .expect(422);
    const invalidId = await request(app.getHttpServer())
      .put('/admin/orders/nope/shipment')
      .set(bearer(5))
      .send({ tracking_number: 'TRK-1' })
      .expect(422);

    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLongTracking.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLongCompany.body.error.code).toBe('VALIDATION_ERROR');
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidId.body.error.code).toBe('VALIDATION_ERROR');
    expect(setShipment).not.toHaveBeenCalled();
  });

  it('accepts a tracking number at the maximum length', async () => {
    const tracking = 'A'.repeat(100);
    await request(app.getHttpServer())
      .put('/admin/orders/42/shipment')
      .set(bearer(5))
      .send({ tracking_number: tracking, shipping_company_name: 'أ'.repeat(100) })
      .expect(200);

    expect(setShipment).toHaveBeenCalledWith(42, 5, {
      tracking_number: tracking,
      shipping_company_name: 'أ'.repeat(100),
    });
  });

  it('returns 404 when the order to ship does not exist', async () => {
    setShipment.mockRejectedValueOnce(
      new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' }),
    );

    const response = await request(app.getHttpServer())
      .put('/admin/orders/99/shipment')
      .set(bearer(5))
      .send({ tracking_number: 'TRK-1' })
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 401 when a refund has no token', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .send({ amount: 5, reason: 'استرداد' })
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(recordRefund).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller lacks orders.manage_payment_shipping', async () => {
    const viewOnly = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(3))
      .send({ amount: 5, reason: 'استرداد' })
      .expect(403);
    const cancelOnly = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(8))
      .send({ amount: 5, reason: 'استرداد' })
      .expect(403);

    expect(viewOnly.body.error.code).toBe('FORBIDDEN');
    expect(cancelOnly.body.error.code).toBe('FORBIDDEN');
    expect(recordRefund).not.toHaveBeenCalled();
  });

  it('records a refund for orders.manage_payment_shipping and for super admin', async () => {
    const payment = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({ amount: 5.5, reason: 'استرداد جزئي' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(4))
      .send({ amount: 0.01, reason: 'أ'.repeat(1000) })
      .expect(201);

    expect(payment.body).toMatchObject({
      id: '80',
      order_id: '42',
      amount: 5,
      recorded_by: '5',
    });
    expect(recordRefund).toHaveBeenNthCalledWith(1, 42, 5, {
      amount: 5.5,
      reason: 'استرداد جزئي',
    });
    expect(recordRefund).toHaveBeenNthCalledWith(2, 42, 4, {
      amount: 0.01,
      reason: 'أ'.repeat(1000),
    });
  });

  it('returns 422 for invalid refund amounts, reasons, extra fields, and ids', async () => {
    const missing = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({})
      .expect(422);
    const zero = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({ amount: 0, reason: 'سبب' })
      .expect(422);
    const negative = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({ amount: -1, reason: 'سبب' })
      .expect(422);
    const extraDecimals = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({ amount: 1.001, reason: 'سبب' })
      .expect(422);
    const emptyReason = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({ amount: 1, reason: '' })
      .expect(422);
    const tooLong = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({ amount: 1, reason: 'أ'.repeat(1001) })
      .expect(422);
    const extra = await request(app.getHttpServer())
      .post('/admin/orders/42/refunds')
      .set(bearer(5))
      .send({ amount: 1, reason: 'سبب', note: 'زيادة' })
      .expect(422);
    const invalidId = await request(app.getHttpServer())
      .post('/admin/orders/nope/refunds')
      .set(bearer(5))
      .send({ amount: 1, reason: 'سبب' })
      .expect(422);

    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(zero.body.error.code).toBe('VALIDATION_ERROR');
    expect(negative.body.error.code).toBe('VALIDATION_ERROR');
    expect(extraDecimals.body.error.code).toBe('VALIDATION_ERROR');
    expect(emptyReason.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    expect(extra.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidId.body.error.code).toBe('VALIDATION_ERROR');
    expect(recordRefund).not.toHaveBeenCalled();
  });

  it('returns 404 when the order to refund does not exist', async () => {
    recordRefund.mockRejectedValueOnce(
      new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' }),
    );

    const response = await request(app.getHttpServer())
      .post('/admin/orders/99/refunds')
      .set(bearer(5))
      .send({ amount: 5, reason: 'استرداد' })
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
