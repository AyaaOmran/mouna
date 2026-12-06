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
import { CategoriesController } from '../../modules/catalog/categories.controller.js';
import { SeasonsController } from '../../modules/catalog/seasons.controller.js';
import { GrandmasController } from '../../modules/grandmas/grandmas.controller.js';
import { GrandmaDetailController } from '../../modules/grandmas/grandma-detail.controller.js';
import { AdminCategoriesController } from '../../modules/catalog/admin-categories.controller.js';
import { AdminSeasonsController } from '../../modules/catalog/admin-seasons.controller.js';
import { AdminGrandmasController } from '../../modules/grandmas/admin-grandmas.controller.js';
import { AdminVoicesController } from '../../modules/grandmas/admin-voices.controller.js';
import { AdminAudioController } from '../../modules/grandmas/admin-audio.controller.js';
import { AdminProductsController } from '../../modules/catalog/admin-products.controller.js';
import { AdminProductImagesUploadController } from '../../modules/catalog/admin-product-images-upload.controller.js';
import { AdminOrdersController } from '../../modules/orders/admin-orders.controller.js';
import { OrdersController } from '../../modules/orders/orders.controller.js';
import { AddressesController } from '../../modules/identity/addresses/addresses.controller.js';
import { NotificationsController } from '../../modules/notifications/notifications.controller.js';
import { AccountController } from '../../modules/identity/account/account.controller.js';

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
  it('allows registered catalog public controllers without a token using their real metadata', async () => {
    const guard = new JwtAuthGuard(new Reflector(), {} as never, {} as never, {} as never);
    for (const [controller, handler] of [
      [CategoriesController, CategoriesController.prototype.list],
      [SeasonsController, SeasonsController.prototype.list],
      [GrandmasController, GrandmasController.prototype.list],
      [GrandmaDetailController, GrandmaDetailController.prototype.detail],
      [GrandmaDetailController, GrandmaDetailController.prototype.voice],
    ] as const) {
      const requestContext = {
        getHandler: () => handler,
        getClass: () => controller,
      } as unknown as ExecutionContext;
      await expect(guard.canActivate(requestContext)).resolves.toBe(true);
    }
  });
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
  it('protects customer-only controllers and account mutations by role', () => {
    const reflector = new Reflector();
    const customerOnly = [
      [OrdersController, OrdersController.prototype.create],
      [AddressesController, AddressesController.prototype.create],
      [NotificationsController, NotificationsController.prototype.list],
    ] as const;
    for (const [controller, handler] of customerOnly) {
      expect(reflector.getAllAndOverride<string[]>(ROLES_KEY, [handler, controller]))
        .toEqual([UserRole.CUSTOMER]);
    }

    expect(reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      AccountController.prototype.getProfile,
      AccountController,
    ])).toBeUndefined();
    for (const handler of [
      AccountController.prototype.updateProfile,
      AccountController.prototype.requestPhoneChange,
      AccountController.prototype.verifyPhoneChange,
      AccountController.prototype.changePassword,
    ]) {
      expect(reflector.getAllAndOverride<string[]>(ROLES_KEY, [handler, AccountController]))
        .toEqual([UserRole.CUSTOMER]);
    }
  });

  it('enforces the permission keys declared on Grandma and Product admin handlers', async () => {
    const handlers = [
      [AdminGrandmasController, AdminGrandmasController.prototype.list, 'grandmas.view'],
      [AdminGrandmasController, AdminGrandmasController.prototype.get, 'grandmas.view'],
      [AdminGrandmasController, AdminGrandmasController.prototype.create, 'grandmas.create_edit'],
      [AdminGrandmasController, AdminGrandmasController.prototype.update, 'grandmas.create_edit'],
      [AdminGrandmasController, AdminGrandmasController.prototype.setOfMonth, 'grandmas.set_of_month'],
      [AdminGrandmasController, AdminGrandmasController.prototype.recipes, 'grandmas.view'],
      [AdminGrandmasController, AdminGrandmasController.prototype.createRecipe, 'grandmas.create_edit'],
      [AdminGrandmasController, AdminGrandmasController.prototype.updateRecipe, 'grandmas.create_edit'],
      [AdminGrandmasController, AdminGrandmasController.prototype.deleteRecipe, 'grandmas.create_edit'],
      [AdminVoicesController, AdminVoicesController.prototype.list, 'grandmas.view'],
      [AdminVoicesController, AdminVoicesController.prototype.create, 'grandmas.create_edit'],
      [AdminVoicesController, AdminVoicesController.prototype.update, 'grandmas.create_edit'],
      [AdminVoicesController, AdminVoicesController.prototype.qr, 'grandmas.view'],
      [AdminAudioController, AdminAudioController.prototype.upload, 'grandmas.create_edit'],
      [AdminProductsController, AdminProductsController.prototype.list, 'products.view'],
      [AdminProductsController, AdminProductsController.prototype.get, 'products.view'],
      [AdminProductsController, AdminProductsController.prototype.create, 'products.create_edit'],
      [AdminProductsController, AdminProductsController.prototype.update, 'products.create_edit'],
      [AdminProductsController, AdminProductsController.prototype.addImage, 'products.create_edit'],
      [AdminProductsController, AdminProductsController.prototype.deleteImage, 'products.create_edit'],
      [AdminProductImagesUploadController, AdminProductImagesUploadController.prototype.upload, 'products.create_edit'],
      [AdminOrdersController, AdminOrdersController.prototype.list, 'orders.view'],
      [AdminOrdersController, AdminOrdersController.prototype.get, 'orders.view'],
      [AdminOrdersController, AdminOrdersController.prototype.update, 'orders.manage_payment_shipping'],
      [AdminOrdersController, AdminOrdersController.prototype.approve, 'orders.accept_reject'],
      [AdminOrdersController, AdminOrdersController.prototype.reject, 'orders.accept_reject'],
      [AdminOrdersController, AdminOrdersController.prototype.cancel, 'orders.cancel'],
      [AdminOrdersController, AdminOrdersController.prototype.updateStatus, 'orders.update_status'],
      [AdminOrdersController, AdminOrdersController.prototype.setShipment, 'orders.manage_payment_shipping'],
      [AdminOrdersController, AdminOrdersController.prototype.createRefund, 'orders.manage_payment_shipping'],
    ] as const;
    for (const [controller, handler, key] of handlers) {
      const repository = { find: vi.fn().mockResolvedValue([{ permission: { key } }]) };
      const guard = new PermissionsGuard(new Reflector(), repository as never);
      const requestContext = {
        getHandler: () => handler,
        getClass: () => controller,
        switchToHttp: () => ({ getRequest: () => ({ user: { id: 3, role: UserRole.ADMIN } }) }),
      } as unknown as ExecutionContext;
      await expect(guard.canActivate(requestContext)).resolves.toBe(true);
      repository.find.mockResolvedValueOnce([]);
      await expect(guard.canActivate(requestContext)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });
  it('enforces the actual category and season controller permission metadata', async () => {
    const repository = { find: vi.fn().mockResolvedValue([{ permission: { key: 'products.create_edit' } }]) };
    const guard = new PermissionsGuard(new Reflector(), repository as never);
    for (const controller of [AdminCategoriesController, AdminSeasonsController]) {
      for (const handler of [controller.prototype.list, controller.prototype.create, controller.prototype.update]) {
        const requestContext = {
          getHandler: () => handler,
          getClass: () => controller,
          switchToHttp: () => ({ getRequest: () => ({ user: { id: 3, role: UserRole.ADMIN } }) }),
        } as unknown as ExecutionContext;
        await expect(guard.canActivate(requestContext)).resolves.toBe(true);
        repository.find.mockResolvedValueOnce([]);
        await expect(guard.canActivate(requestContext)).rejects.toBeInstanceOf(ForbiddenException);
      }
    }
  });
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

  it('fails closed for unprotected /admin/* routes', async () => {
    const mocks = createGuard({});
    const requestContext = {
      getHandler: () => function handler() {},
      getClass: () => function Controller() {},
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 3, role: UserRole.ADMIN },
          originalUrl: '/api/v1/admin/unprotected',
        }),
      }),
    } as unknown as ExecutionContext;

    await expect(mocks.guard.canActivate(requestContext)).rejects.toBeInstanceOf(ForbiddenException);
  });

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
