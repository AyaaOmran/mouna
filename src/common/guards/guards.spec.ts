import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { PermissionsGuard } from './permissions.guard.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import { UserRole, UserStatus } from '../../modules/identity/entities/user.entity.js';

function context(request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => function handler() {},
    getClass: () => function Controller() {},
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => () => undefined,
    }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  function createGuard(overrides: {
    publicRoute?: boolean;
    verify?: () => unknown;
    user?: Record<string, unknown> | null;
  } = {}) {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => key === IS_PUBLIC_KEY ? overrides.publicRoute ?? false : undefined),
    } as unknown as Reflector;
    const jwtService = {
      verify: vi.fn(overrides.verify ?? (() => ({ sub: 7 }))),
    };
    const configService = {
      getOrThrow: vi.fn(() => 'test-access-secret'),
    };
    const defaultUser = {
      id: 7,
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
    };
    const userRepository = {
      findOne: vi.fn().mockResolvedValue(
        Object.prototype.hasOwnProperty.call(overrides, 'user')
          ? overrides.user
          : defaultUser,
      ),
    };

    return {
      guard: new JwtAuthGuard(reflector, jwtService as never, configService as never, userRepository as never),
      jwtService,
      userRepository,
    };
  }

  it('allows a public route without a token', async () => {
    const mocks = createGuard({ publicRoute: true });

    await expect(mocks.guard.canActivate(context({ headers: {} }))).resolves.toBe(true);
  });

  it('rejects a missing or malformed Bearer token', async () => {
    const mocks = createGuard();

    await expect(mocks.guard.canActivate(context({ headers: {} }))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('verifies HS256 and loads the user onto request.user', async () => {
    const mocks = createGuard();
    const request = { headers: { authorization: 'Bearer valid-token' } };

    await expect(mocks.guard.canActivate(context(request))).resolves.toBe(true);
    expect(mocks.jwtService.verify).toHaveBeenCalledWith('valid-token', {
      secret: 'test-access-secret',
      algorithms: ['HS256'],
    });
    expect(request).toHaveProperty('user', { id: 7, role: UserRole.CUSTOMER });
  });

  it('rejects a missing user and a disabled user', async () => {
    const missing = createGuard({ user: null });
    await expect(missing.guard.canActivate(context({
      headers: { authorization: 'Bearer valid-token' },
    }))).rejects.toBeInstanceOf(UnauthorizedException);

    const disabled = createGuard({
      user: { id: 7, role: UserRole.CUSTOMER, status: UserStatus.DISABLED },
    });
    await expect(disabled.guard.canActivate(context({
      headers: { authorization: 'Bearer valid-token' },
    }))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('PermissionsGuard', () => {
  function createGuard(options: {
    role?: string;
    roles?: string[];
    requiredKeys?: string[];
    assignedKeys?: string[];
  }) {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === ROLES_KEY) return options.roles;
        if (key === REQUIRE_PERMISSION_KEY) return options.requiredKeys;
        return undefined;
      }),
    } as unknown as Reflector;
    const userPermissionRepository = {
      find: vi.fn().mockResolvedValue(
        (options.assignedKeys ?? []).map((key) => ({ permission: { key } })),
      ),
    };

    return {
      guard: new PermissionsGuard(reflector, userPermissionRepository as never),
      userPermissionRepository,
    };
  }

  it('allows routes with no role or permission metadata', async () => {
    const mocks = createGuard({});

    await expect(mocks.guard.canActivate(context({
      user: { id: 1, role: UserRole.CUSTOMER },
    }))).resolves.toBe(true);
  });

  it('rejects customer for an admin permission', async () => {
    const mocks = createGuard({ requiredKeys: ['orders.view'] });

    await expect(mocks.guard.canActivate(context({
      user: { id: 2, role: UserRole.CUSTOMER },
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows admin with the required key and rejects admin without it', async () => {
    const allowed = createGuard({ requiredKeys: ['orders.view'], assignedKeys: ['orders.view'] });
    await expect(allowed.guard.canActivate(context({
      user: { id: 3, role: UserRole.ADMIN },
    }))).resolves.toBe(true);

    const denied = createGuard({ requiredKeys: ['orders.view'], assignedKeys: ['products.view'] });
    await expect(denied.guard.canActivate(context({
      user: { id: 3, role: UserRole.ADMIN },
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('supports OR permission keys', async () => {
    const mocks = createGuard({
      requiredKeys: ['orders.view', 'dashboard.view_stats'],
      assignedKeys: ['dashboard.view_stats'],
    });

    await expect(mocks.guard.canActivate(context({
      user: { id: 3, role: UserRole.ADMIN },
    }))).resolves.toBe(true);
  });

  it('allows super_admin without checking permissions', async () => {
    const mocks = createGuard({ requiredKeys: ['orders.view'], assignedKeys: [] });

    await expect(mocks.guard.canActivate(context({
      user: { id: 4, role: UserRole.SUPER_ADMIN },
    }))).resolves.toBe(true);
  });

  it('enforces the super_admin role decorator', async () => {
    const allowed = createGuard({ roles: [UserRole.SUPER_ADMIN] });
    await expect(allowed.guard.canActivate(context({
      user: { id: 4, role: UserRole.SUPER_ADMIN },
    }))).resolves.toBe(true);

    const denied = createGuard({ roles: [UserRole.SUPER_ADMIN] });
    await expect(denied.guard.canActivate(context({
      user: { id: 3, role: UserRole.ADMIN },
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
