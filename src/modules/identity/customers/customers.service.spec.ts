import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import type { AuthenticatedRequestUser } from '../../../common/guards/jwt-auth.guard.js';
import { Address } from '../entities/address.entity.js';
import { UserPermission } from '../entities/user-permission.entity.js';
import { User, UserRole } from '../entities/user.entity.js';
import { CustomersService } from './customers.service.js';

describe('CustomersService', () => {
  const customer = {
    id: 7,
    role: UserRole.CUSTOMER,
    first_name: 'نور',
    last_name: 'أحمد',
    phone: '963900000000',
    password_hash: 'secret-password-hash',
    status: 'active',
    created_at: new Date('2026-01-01T00:00:00Z'),
    updated_at: new Date('2026-01-02T00:00:00Z'),
  };

  function setup() {
    const users = {
      findAndCount: vi.fn(),
      findOne: vi.fn(),
    } as unknown as Repository<User>;
    const addresses = { find: vi.fn() } as unknown as Repository<Address>;
    const permissions = { existsBy: vi.fn() } as unknown as Repository<UserPermission>;
    return {
      service: new CustomersService(users, addresses, permissions),
      users,
      addresses,
      permissions,
    };
  }

  it('lists only customers with pagination and q search', async () => {
    const { service, users } = setup();
    vi.mocked(users.findAndCount).mockResolvedValue([[customer as unknown as User], 21]);

    const result = await service.list({ q: 'نور', page: 2, limit: 10 });

    expect(users.findAndCount).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.arrayContaining([expect.objectContaining({ role: UserRole.CUSTOMER })]),
      order: { created_at: 'DESC', id: 'DESC' },
      skip: 10,
      take: 10,
    }));
    expect(result).toEqual({
      data: [expect.not.objectContaining({ password_hash: expect.anything() })],
      meta: { page: 2, limit: 10, total: 21, total_pages: 3 },
    });
  });

  it('defaults pagination and redacts secret fields', async () => {
    const { service, users } = setup();
    vi.mocked(users.findAndCount).mockResolvedValue([[customer as unknown as User], 1]);

    const result = await service.list({ page: 1, limit: 20 });

    expect(users.findAndCount).toHaveBeenCalledWith(expect.objectContaining({
      where: { role: UserRole.CUSTOMER },
    }));
    expect(result.data[0]).not.toHaveProperty('password_hash');
    expect(result.data[0]).not.toHaveProperty('token_hash');
  });

  it('returns 404 for a missing or non-customer user', async () => {
    const { service, users } = setup();
    vi.mocked(users.findOne).mockResolvedValue(null);

    await expect(service.detail(7, { id: 1, role: 'super_admin' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns active addresses only for an authorized admin', async () => {
    const { service, users, addresses, permissions } = setup();
    vi.mocked(users.findOne).mockResolvedValue(customer as unknown as User);
    vi.mocked(permissions.existsBy).mockResolvedValue(true);
    vi.mocked(addresses.find).mockResolvedValue([{ id: 3, user_id: 7, city: 'دمشق' } as Address]);

    const result = await service.detail(7, { id: 2, role: 'admin' } as AuthenticatedRequestUser);

    expect(permissions.existsBy).toHaveBeenCalledWith({
      user_id: 2,
      permission: { key: 'customers.view_addresses' },
    });
    expect(addresses.find).toHaveBeenCalled();
    expect(result.addresses).toHaveLength(1);
  });

  it('returns addresses for super_admin and empty addresses without permission', async () => {
    const { service, users, addresses, permissions } = setup();
    vi.mocked(users.findOne).mockResolvedValue(customer as unknown as User);
    vi.mocked(addresses.find).mockResolvedValue([{ id: 4, user_id: 7 } as Address]);

    const superResult = await service.detail(7, { id: 1, role: 'super_admin' });
    expect(superResult.addresses).toHaveLength(1);
    expect(permissions.existsBy).not.toHaveBeenCalled();

    vi.mocked(permissions.existsBy).mockResolvedValue(false);
    vi.mocked(addresses.find).mockClear();
    const adminResult = await service.detail(7, { id: 2, role: 'admin' });
    expect(adminResult.addresses).toEqual([]);
    expect(addresses.find).not.toHaveBeenCalled();
  });
});
