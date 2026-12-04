import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DataSource,
  In,
  type EntityManager,
  type FindOptionsWhere,
} from 'typeorm';
import { pageResult } from '../../../common/pagination.js';
import { ActivityLogService } from '../activity-log.service.js';
import { PasswordService } from '../auth/password.service.js';
import { ActivityLog } from '../entities/activity-log.entity.js';
import { Permission } from '../entities/permission.entity.js';
import { SystemSetting } from '../entities/system-setting.entity.js';
import { UserPermission } from '../entities/user-permission.entity.js';
import { User, UserRole, UserStatus } from '../entities/user.entity.js';
import { PaymentMethod } from '../../payments/entities/payment-method.entity.js';
import type {
  ActivityLogListQuery,
  AdminCreateInput,
  AdminListQuery,
  AdminUpdateInput,
  PermissionAssignment,
} from './super-admin.dto.js';

export function expandPermissionKeys(permissionKeys: readonly string[]): string[] {
  const expanded = new Set(permissionKeys);
  for (const key of permissionKeys) {
    const dot = key.indexOf('.');
    if (dot <= 0) continue;
    const resource = key.slice(0, dot);
    const action = key.slice(dot + 1);
    const mutatingAction =
      action === 'create_edit' ||
      action === 'accept_reject' ||
      action === 'cancel' ||
      action === 'change_status' ||
      action === 'set_of_month' ||
      action === 'manage_plans' ||
      action === 'update_delivery_status' ||
      action.startsWith('manage_') ||
      action.startsWith('update_') ||
      action.startsWith('create_') ||
      action.startsWith('edit_') ||
      action.startsWith('delete_');
    if (mutatingAction) expanded.add(`${resource}.view`);
  }
  return [...expanded];
}

@Injectable()
export class SuperAdminService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly passwords: PasswordService,
    private readonly activity: ActivityLogService,
  ) {}

  async listAdmins(query: AdminListQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const users = this.dataSource.getRepository(User);
    const where: FindOptionsWhere<User> = { role: UserRole.ADMIN };
    if (query.status) where.status = query.status;

    const [rows, total] = await users.findAndCount({
      where,
      order: { created_at: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const data = await Promise.all(rows.map((user) => this.adminResponse(this.dataSource.manager, user)));
    return pageResult(data, page, limit, total);
  }

  async createAdmin(input: AdminCreateInput, actorId?: number) {
    return this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      if (await users.findOne({ where: { phone: input.phone } })) {
        throw new ConflictException({ code: 'PHONE_ALREADY_EXISTS', message: 'رقم الهاتف مستخدم بالفعل' });
      }

      const permissions = await this.validatePermissionIds(manager, input.permission_ids ?? []);
      const password_hash = await this.passwords.hash(input.password);
      let admin: User;
      try {
        admin = await users.save(users.create({
          role: UserRole.ADMIN,
          first_name: input.first_name,
          last_name: input.last_name,
          phone: input.phone,
          password_hash,
          status: UserStatus.ACTIVE,
        }));
      } catch (error) {
        if (this.isUniqueViolation(error)) {
          throw new ConflictException({ code: 'PHONE_ALREADY_EXISTS', message: 'رقم الهاتف مستخدم بالفعل' });
        }
        throw error;
      }

      await this.replacePermissionRows(manager, admin.id, permissions);
      if (actorId !== undefined) {
        await this.activity.record(manager, actorId, 'admin.create', 'admin', admin.id);
      }
      return this.adminResponse(manager, admin, permissions);
    });
  }

  async getAdmin(adminId: number) {
    const user = await this.dataSource.getRepository(User).findOne({ where: { id: adminId } });
    if (!user || user.role !== UserRole.ADMIN) {
      throw new NotFoundException({ code: 'ADMIN_NOT_FOUND', message: 'المشرف غير موجود' });
    }
    return this.adminResponse(this.dataSource.manager, user);
  }

  async updateAdmin(adminId: number, input: AdminUpdateInput, actorId?: number) {
    return this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const admin = await users.findOne({
        where: { id: adminId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!admin || admin.role !== UserRole.ADMIN) {
        throw new NotFoundException({ code: 'ADMIN_NOT_FOUND', message: 'المشرف غير موجود' });
      }

      if (input.phone !== undefined && input.phone !== admin.phone) {
        const duplicate = await users.findOne({ where: { phone: input.phone } });
        if (duplicate) {
          throw new ConflictException({ code: 'PHONE_ALREADY_EXISTS', message: 'رقم الهاتف مستخدم بالفعل' });
        }
        admin.phone = input.phone;
      }
      if (input.first_name !== undefined) admin.first_name = input.first_name;
      if (input.last_name !== undefined) admin.last_name = input.last_name;
      if (input.status !== undefined) admin.status = input.status;
      if (input.password !== undefined) admin.password_hash = await this.passwords.hash(input.password);

      let saved: User;
      try {
        saved = await users.save(admin);
      } catch (error) {
        if (this.isUniqueViolation(error)) {
          throw new ConflictException({ code: 'PHONE_ALREADY_EXISTS', message: 'رقم الهاتف مستخدم بالفعل' });
        }
        throw error;
      }

      if (actorId !== undefined) {
        await this.activity.record(manager, actorId, 'admin.update', 'admin', saved.id);
      }
      return this.adminResponse(manager, saved);
    });
  }

  async setAdminPermissions(adminId: number, input: PermissionAssignment, actorId?: number) {
    return this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const admin = await users.findOne({
        where: { id: adminId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!admin || admin.role !== UserRole.ADMIN) {
        throw new NotFoundException({ code: 'ADMIN_NOT_FOUND', message: 'المشرف غير موجود' });
      }

      const permissions = await this.validatePermissionIds(manager, input.permission_ids);
      await this.replacePermissionRows(manager, admin.id, permissions);
      if (actorId !== undefined) {
        await this.activity.record(manager, actorId, 'admin.permissions.replace', 'admin', admin.id);
      }
      return this.adminResponse(manager, admin, permissions);
    });
  }

  async listPermissions() {
    const rows = await this.dataSource.getRepository(Permission).find({ order: { id: 'ASC' } });
    return rows.map((permission) => ({ id: String(permission.id), key: permission.key }));
  }

  async getSystemSettings() {
    const settings = await this.dataSource.getRepository(SystemSetting).findOneBy({ id: 1 });
    if (!settings) {
      throw new NotFoundException({ code: 'SYSTEM_SETTINGS_NOT_FOUND', message: 'إعدادات النظام غير موجودة' });
    }
    return {
      platform_name: settings.platform_name,
      currency: settings.currency,
      payment_deadline_minutes: settings.payment_deadline_minutes,
      commission_rate: settings.commission_rate == null ? null : Number(settings.commission_rate),
    };
  }

  async listPaymentMethods() {
    const rows = await this.dataSource.getRepository(PaymentMethod).find({ order: { id: 'ASC' } });
    return rows.map((method) => ({
      id: String(method.id),
      name: method.name,
      type: method.type,
      is_active: method.isActive,
    }));
  }

  async listActivityLogs(query: ActivityLogListQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const qb = this.dataSource.getRepository(ActivityLog).createQueryBuilder('log');

    if (query.user_id !== undefined) qb.andWhere('log.user_id = :userId', { userId: query.user_id });
    if (query.entity_type !== undefined) qb.andWhere('log.entity_type = :entityType', { entityType: query.entity_type });
    if (query.date_from !== undefined) {
      qb.andWhere('log.occurred_at >= :dateFrom', { dateFrom: new Date(`${query.date_from}T00:00:00.000Z`) });
    }
    if (query.date_to !== undefined) {
      qb.andWhere('log.occurred_at < :dateTo', { dateTo: this.nextDay(query.date_to) });
    }

    const [rows, total] = await qb
      .orderBy('log.occurred_at', 'DESC')
      .addOrderBy('log.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return pageResult(rows.map((row) => this.activityResponse(row)), page, limit, total);
  }

  private async validatePermissionIds(manager: EntityManager, ids: number[]): Promise<Permission[]> {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) return [];
    const repository = manager.getRepository(Permission);
    const selected = await repository.findBy({ id: In(uniqueIds) });
    if (selected.length !== uniqueIds.length) {
      throw new UnprocessableEntityException({ code: 'PERMISSION_NOT_FOUND', message: 'إحدى الصلاحيات غير موجودة' });
    }

    const expandedKeys = expandPermissionKeys(selected.map((permission) => permission.key));
    const expanded = await repository.findBy({ key: In(expandedKeys) });
    if (expanded.length !== expandedKeys.length) {
      throw new UnprocessableEntityException({ code: 'PERMISSION_NOT_FOUND', message: 'إحدى الصلاحيات غير موجودة' });
    }
    return expanded;
  }

  private async replacePermissionRows(manager: EntityManager, userId: number, permissions: Permission[]) {
    const links = manager.getRepository(UserPermission);
    await links.delete({ user_id: userId });
    if (permissions.length > 0) {
      await links.save(permissions.map((permission) => links.create({ user_id: userId, permission_id: permission.id })));
    }
  }

  private async adminResponse(manager: EntityManager, user: User, suppliedPermissions?: Permission[]) {
    let permissions = suppliedPermissions;
    if (!permissions) {
      const links = await manager.getRepository(UserPermission).find({ where: { user_id: user.id } });
      const ids = links.map((link) => link.permission_id);
      permissions = ids.length === 0
        ? []
        : await manager.getRepository(Permission).findBy({ id: In(ids) });
      permissions.sort((a, b) => a.id - b.id);
    }

    return {
      id: String(user.id),
      role: user.role,
      first_name: user.first_name,
      last_name: user.last_name,
      phone: user.phone,
      status: user.status,
      created_at: this.timestamp(user.created_at),
      updated_at: this.timestamp(user.updated_at),
      permissions: permissions.map((permission) => ({ id: String(permission.id), key: permission.key })),
    };
  }

  private activityResponse(log: ActivityLog) {
    return {
      id: String(log.id),
      user_id: String(log.user_id),
      action: log.action,
      entity_type: log.entity_type,
      entity_id: log.entity_id == null ? null : String(log.entity_id),
      occurred_at: this.timestamp(log.occurred_at),
    };
  }

  private timestamp(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : String(value);
  }

  private nextDay(value: string): Date {
    const date = new Date(`${value}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date;
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
  }
}
