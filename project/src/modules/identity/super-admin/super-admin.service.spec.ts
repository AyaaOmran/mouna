import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager} from 'typeorm';
import { ActivityLog } from '../entities/activity-log.entity.js';
import { Permission } from '../entities/permission.entity.js';
import { SystemSetting } from '../entities/system-setting.entity.js';
import { UserPermission } from '../entities/user-permission.entity.js';
import { User, UserRole, UserStatus } from '../entities/user.entity.js';
import { PaymentMethod } from '../../payments/entities/payment-method.entity.js';
import type { PasswordService } from '../auth/password.service.js';
import type { ActivityLogService } from '../activity-log.service.js';
import { expandPermissionKeys, SuperAdminService } from './super-admin.service.js';

function admin(overrides: Partial<User> = {}): User {
  return {
    id: 7,
    role: UserRole.ADMIN,
    first_name: 'نور',
    last_name: 'أحمد',
    phone: '+963900000007',
    password_hash: '$hash$',
    status: UserStatus.ACTIVE,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  } as User;
}

function queryBuilder() {
  return {
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
  };
}

describe('SuperAdminService', () => {
  it('automatically adds matching view permissions for mutating keys', () => {
    expect(expandPermissionKeys(['orders.manage_payment_shipping']))
      .toEqual(expect.arrayContaining(['orders.manage_payment_shipping', 'orders.view']));
    expect(expandPermissionKeys(['products.create_edit', 'grandmas.change_status']))
      .toEqual(expect.arrayContaining(['products.view', 'grandmas.view']));
  });

  let service: SuperAdminService;
  let repos: Map<unknown, Record<string, ReturnType<typeof vi.fn>>>;
  let users: Record<string, ReturnType<typeof vi.fn>>;
  let permissions: Record<string, ReturnType<typeof vi.fn>>;
  let links: Record<string, ReturnType<typeof vi.fn>>;
  let activityLogs: Record<string, ReturnType<typeof vi.fn>>;
  let qb: ReturnType<typeof queryBuilder>;
  let passwords: { hash: ReturnType<typeof vi.fn> };
  let activity: { record: ReturnType<typeof vi.fn> };
  let dataSource: Record<string, unknown>;

  beforeEach(() => {
    users = { findAndCount: vi.fn(), findOne: vi.fn(), save: vi.fn(), create: vi.fn((value) => ({ id: 7, ...value })) };
    permissions = { find: vi.fn(), findBy: vi.fn(), findOneBy: vi.fn(), delete: vi.fn(), save: vi.fn() };
    links = { find: vi.fn(), delete: vi.fn(), save: vi.fn(), create: vi.fn((value) => value) };
    activityLogs = { createQueryBuilder: vi.fn() };
    qb = queryBuilder();
    activityLogs.createQueryBuilder.mockReturnValue(qb);
    repos = new Map([
      [User, users], [Permission, permissions], [UserPermission, links],
      [ActivityLog, activityLogs], [SystemSetting, permissions], [PaymentMethod, permissions],
    ]);
    passwords = { hash: vi.fn().mockResolvedValue('$new-hash$') };
    activity = { record: vi.fn().mockResolvedValue(undefined) };
    dataSource = {
      manager: null,
      getRepository: vi.fn((entity: unknown) => {
        const repo = repos.get(entity);
        if (!repo) throw new Error('Unexpected repository');
        return repo;
      }),
      transaction: vi.fn(),
    };
    dataSource.manager = dataSource;
    (dataSource.transaction as ReturnType<typeof vi.fn>).mockImplementation(async (work: (manager: EntityManager) => Promise<unknown>) => work(dataSource as unknown as EntityManager));
    service = new SuperAdminService(
      dataSource as unknown as DataSource,
      passwords as unknown as PasswordService,
      activity as unknown as ActivityLogService,
    );
  });

  it('lists admins with role/status filters and pagination', async () => {
    users.findAndCount.mockResolvedValue([[admin()], 23]);
    links.find.mockResolvedValue([{ permission_id: 2 }]);
    permissions.findBy.mockResolvedValue([{ id: 2, key: 'customers.manage' }]);

    const result = await service.listAdmins({ status: UserStatus.ACTIVE, page: 2, limit: 10 });

    expect(users.findAndCount).toHaveBeenCalledWith(expect.objectContaining({
      where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE }, skip: 10, take: 10,
    }));
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 23, total_pages: 3 });
    expect(result.data[0].permissions).toEqual([{ id: '2', key: 'customers.manage' }]);
  });

  it('gets an admin only when the target role is admin', async () => {
    users.findOne.mockResolvedValue(admin());
    links.find.mockResolvedValue([]);

    const result = await service.getAdmin(7);

    expect(users.findOne).toHaveBeenCalledWith({ where: { id: 7 } });
    expect(result.id).toBe('7');
    users.findOne.mockResolvedValue(admin({ role: UserRole.CUSTOMER }));
    await expect(service.getAdmin(7)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates an admin, hashes password, replaces permissions and records activity', async () => {
    users.findOne.mockResolvedValue(null);
    permissions.findBy.mockResolvedValue([{ id: 2, key: 'customers.manage' }]);
    users.save.mockResolvedValue(admin());

    const result = await service.createAdmin({
      first_name: 'نور', last_name: 'أحمد', phone: '+963900000007', password: 'password123', permission_ids: [2, 2],
    }, 1);

    expect(passwords.hash).toHaveBeenCalledWith('password123');
    expect(users.save).toHaveBeenCalled();
    expect(links.delete).toHaveBeenCalledWith({ user_id: 7 });
    expect(links.save).toHaveBeenCalled();
    expect(activity.record).toHaveBeenCalledWith(dataSource, 1, 'admin.create', 'admin', 7);
    expect(result.role).toBe(UserRole.ADMIN);
  });

  it('rejects duplicate phone during create and validates unique permission ids', async () => {
    users.findOne.mockResolvedValue(admin());
    await expect(service.createAdmin({ first_name: 'نور', last_name: 'أحمد', phone: '+963900000007', password: 'password123' })).rejects.toBeInstanceOf(ConflictException);

    users.findOne.mockResolvedValue(null);
    permissions.findBy.mockResolvedValue([]);
    await expect(service.createAdmin({ first_name: 'نور', last_name: 'أحمد', phone: '+963900000008', password: 'password123', permission_ids: [99] })).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('updates target role/phone/status and hashes a changed password', async () => {
    const target = admin();
    users.findOne.mockResolvedValueOnce(target).mockResolvedValueOnce(null);
    users.save.mockImplementation(async (value) => value);
    links.find.mockResolvedValue([]);

    const result = await service.updateAdmin(7, {
      first_name: 'لين', phone: '+963900000008', status: UserStatus.DISABLED, password: 'newpassword',
    }, 1);

    expect(target.role).toBe(UserRole.ADMIN);
    expect(target.phone).toBe('+963900000008');
    expect(target.status).toBe(UserStatus.DISABLED);
    expect(target.password_hash).toBe('$new-hash$');
    expect(passwords.hash).toHaveBeenCalledWith('newpassword');
    expect(activity.record).toHaveBeenCalledWith(dataSource, 1, 'admin.update', 'admin', 7);
    expect(result.status).toBe(UserStatus.DISABLED);
  });

  it('rejects duplicate update phone and missing/non-admin target', async () => {
    users.findOne.mockResolvedValueOnce(admin()).mockResolvedValueOnce(admin({ id: 8 }));
    await expect(service.updateAdmin(7, { phone: '+963900000008' })).rejects.toBeInstanceOf(ConflictException);

    users.findOne.mockReset().mockResolvedValue(null);
    await expect(service.updateAdmin(7, { first_name: 'لين' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('replaces permissions atomically and reports unknown permission id', async () => {
    users.findOne.mockResolvedValue(admin());
    permissions.findBy.mockResolvedValue([{ id: 3, key: 'orders.manage' }]);

    await service.setAdminPermissions(7, { permission_ids: [3] }, 1);

    expect(links.delete).toHaveBeenCalledWith({ user_id: 7 });
    expect(links.save).toHaveBeenCalled();
    expect(activity.record).toHaveBeenCalledWith(dataSource, 1, 'admin.permissions.replace', 'admin', 7);

    links.delete.mockClear();
    permissions.findBy.mockResolvedValue([]);
    await expect(service.setAdminPermissions(7, { permission_ids: [99] })).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(links.delete).not.toHaveBeenCalled();
  });

  it('lists permissions, system settings and payment methods as read-only endpoints', async () => {
    permissions.find.mockResolvedValueOnce([{ id: 1, key: 'a' }, { id: 2, key: 'b' }]);
    await expect(service.listPermissions()).resolves.toEqual([{ id: '1', key: 'a' }, { id: '2', key: 'b' }]);

    permissions.findOneBy.mockResolvedValue({ platform_name: 'مونة', currency: 'SYP', payment_deadline_minutes: 30, commission_rate: '12.50' });
    await expect(service.getSystemSettings()).resolves.toEqual({ platform_name: 'مونة', currency: 'SYP', payment_deadline_minutes: 30, commission_rate: 12.5 });

    permissions.find.mockResolvedValueOnce([{ id: 4, name: 'نقداً', type: 'cash_on_delivery', isActive: true }]);
    await expect(service.listPaymentMethods()).resolves.toEqual([{ id: '4', name: 'نقداً', type: 'cash_on_delivery', is_active: true }]);
  });

  it('returns 404 when singleton system settings are missing', async () => {
    permissions.findOneBy.mockResolvedValue(null);
    await expect(service.getSystemSettings()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('never includes password_hash in create/get/list/update responses', async () => {
    users.findOne.mockReset().mockResolvedValue(null);
    permissions.findBy.mockResolvedValue([]);
    users.save.mockResolvedValue(admin());

    const created = await service.createAdmin({
      first_name: 'نور', last_name: 'أحمد', phone: '+963900000009', password: 'password123',
    }, 1);
    expect(JSON.stringify(created)).not.toContain('password_hash');

    users.findOne.mockResolvedValue(admin());
    links.find.mockResolvedValue([]);
    const got = await service.getAdmin(7);
    expect(JSON.stringify(got)).not.toContain('password_hash');

    users.findAndCount.mockResolvedValue([[admin()], 1]);
    links.find.mockResolvedValue([]);
    const listed = await service.listAdmins({ page: 1, limit: 20 });
    expect(JSON.stringify(listed)).not.toContain('password_hash');
  });

  it('returns 404 for customer targets on get, update and permission replacement', async () => {
    users.findOne.mockReset().mockResolvedValue(admin({ role: UserRole.CUSTOMER }));
    await expect(service.getAdmin(7)).rejects.toBeInstanceOf(NotFoundException);

    users.findOne.mockReset().mockResolvedValue(admin({ role: UserRole.CUSTOMER }));
    await expect(service.updateAdmin(7, { status: UserStatus.DISABLED })).rejects.toBeInstanceOf(NotFoundException);

    users.findOne.mockReset().mockResolvedValue(admin({ role: UserRole.CUSTOMER }));
    await expect(service.setAdminPermissions(7, { permission_ids: [] })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('paginates activity logs and applies user/entity/date filters', async () => {
    qb.getManyAndCount.mockResolvedValue([[{
      id: 5, user_id: 3, action: 'admin.update', entity_type: 'admin', entity_id: 7,
      occurred_at: new Date('2026-12-02T10:00:00.000Z'),
    }], 22]);

    const result = await service.listActivityLogs({
      user_id: 3, entity_type: 'admin', date_from: '2026-12-01', date_to: '2026-12-02', page: 2, limit: 10,
    });

    expect(qb.andWhere).toHaveBeenCalledWith('log.user_id = :userId', { userId: 3 });
    expect(qb.andWhere).toHaveBeenCalledWith('log.entity_type = :entityType', { entityType: 'admin' });
    expect(qb.andWhere).toHaveBeenCalledWith('log.occurred_at >= :dateFrom', { dateFrom: new Date('2026-12-01T00:00:00.000Z') });
    expect(qb.andWhere).toHaveBeenCalledWith('log.occurred_at < :dateTo', { dateTo: new Date('2026-12-03T00:00:00.000Z') });
    expect(qb.skip).toHaveBeenCalledWith(10);
    expect(qb.take).toHaveBeenCalledWith(10);
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 22, total_pages: 3 });
    expect(result.data[0]).toMatchObject({ id: '5', user_id: '3', entity_id: '7' });
  });
});
