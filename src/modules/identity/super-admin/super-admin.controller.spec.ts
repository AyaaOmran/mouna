import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { SuperAdminController } from './super-admin.controller.js';
import type { SuperAdminService } from './super-admin.service.js';

function requestWithActor(id = 99): Request {
  return { user: { id, role: 'super_admin' } } as unknown as Request;
}

describe('SuperAdminController', () => {
  it('defines and delegates all 9 SuperAdminController routes', async () => {
    const superAdmin = {
      listAdmins: vi.fn().mockResolvedValue({ data: [] }),
      createAdmin: vi.fn().mockResolvedValue({ id: '7' }),
      getAdmin: vi.fn().mockResolvedValue({ id: '7' }),
      updateAdmin: vi.fn().mockResolvedValue({ id: '7' }),
      setAdminPermissions: vi.fn().mockResolvedValue({ id: '7' }),
      listPermissions: vi.fn().mockResolvedValue([]),
      getSystemSettings: vi.fn().mockResolvedValue({}),
      listPaymentMethods: vi.fn().mockResolvedValue([]),
      listActivityLogs: vi.fn().mockResolvedValue({ data: [] }),
    };
    const controller = new SuperAdminController(superAdmin as unknown as SuperAdminService);
    const request = requestWithActor(99);

    await expect(controller.listAdmins({ page: 1, limit: 20 })).resolves.toEqual({ data: [] });
    await expect(controller.createAdmin({ first_name: 'نور', last_name: 'أحمد', phone: '+963900000007', password: 'password123' }, request)).resolves.toEqual({ id: '7' });
    await expect(controller.getAdmin({ adminId: 7 })).resolves.toEqual({ id: '7' });
    await expect(controller.updateAdmin({ adminId: 7 }, { status: 'disabled' as never }, request)).resolves.toEqual({ id: '7' });
    await expect(controller.setAdminPermissions({ adminId: 7 }, { permission_ids: [2] }, request)).resolves.toEqual({ id: '7' });
    await expect(controller.listPermissions()).resolves.toEqual([]);
    await expect(controller.getSystemSettings()).resolves.toEqual({});
    await expect(controller.listPaymentMethods()).resolves.toEqual([]);
    await expect(controller.listActivityLogs({ page: 2, limit: 10 })).resolves.toEqual({ data: [] });

    expect(superAdmin.listAdmins).toHaveBeenCalledWith({ page: 1, limit: 20 });
    expect(superAdmin.createAdmin).toHaveBeenCalledWith(expect.objectContaining({ phone: '+963900000007' }), 99);
    expect(superAdmin.getAdmin).toHaveBeenCalledWith(7);
    expect(superAdmin.updateAdmin).toHaveBeenCalledWith(7, { status: 'disabled' }, 99);
    expect(superAdmin.setAdminPermissions).toHaveBeenCalledWith(7, { permission_ids: [2] }, 99);
    expect(superAdmin.listPermissions).toHaveBeenCalledOnce();
    expect(superAdmin.getSystemSettings).toHaveBeenCalledOnce();
    expect(superAdmin.listPaymentMethods).toHaveBeenCalledOnce();
    expect(superAdmin.listActivityLogs).toHaveBeenCalledWith({ page: 2, limit: 10 });
  });

  it('requires an authenticated actor for create/update/permission mutations', () => {
    const superAdmin = {
      createAdmin: vi.fn(),
      updateAdmin: vi.fn(),
      setAdminPermissions: vi.fn(),
    };
    const controller = new SuperAdminController(superAdmin as unknown as SuperAdminService);

    expect(() => controller.createAdmin({ first_name: 'نور', last_name: 'أحمد', phone: '+963900000007', password: 'password123' }, {} as Request)).toThrow(UnauthorizedException);
    expect(() => controller.updateAdmin({ adminId: 7 }, { status: 'disabled' as never }, {} as Request)).toThrow(UnauthorizedException);
    expect(() => controller.setAdminPermissions({ adminId: 7 }, { permission_ids: [2] }, {} as Request)).toThrow(UnauthorizedException);
  });

  it('has no DELETE route and exposes only the documented Super Admin routes', () => {
    const prototype = SuperAdminController.prototype;
    const deleteHandlers = Object.getOwnPropertyNames(prototype).filter((name) => {
      const handler = Reflect.get(prototype, name);
      return typeof handler === 'function' && Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.DELETE;
    });
    expect(deleteHandlers).toEqual([]);

    const routeMethods: string[] = [];
    for (const name of Object.getOwnPropertyNames(prototype)) {
      const handler = Reflect.get(prototype, name);
      if (typeof handler !== 'function') continue;
      const method = Reflect.getMetadata(METHOD_METADATA, handler);
      const path = Reflect.getMetadata(PATH_METADATA, handler);
      if (method !== undefined && path !== undefined) routeMethods.push(`${method}:${path}`);
    }
    expect(routeMethods).toHaveLength(9);
    expect(routeMethods).not.toContain(`${RequestMethod.DELETE}:admins/:adminId`);
  });
});
