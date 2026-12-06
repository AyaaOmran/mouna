import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { UserPermission } from '../../modules/identity/entities/user-permission.entity.js';
import { UserRole } from '../../modules/identity/entities/user.entity.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthenticatedRequestUser } from './jwt-auth.guard.js';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(UserPermission)
    private readonly userPermissionRepository: Repository<UserPermission>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredKeys = this.reflector.getAllAndOverride<string[]>(REQUIRE_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedRequestUser;
      url?: string;
      originalUrl?: string;
    }>();

    if (!roles?.length && !requiredKeys?.length) {
      const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      const path = request.originalUrl ?? request.url ?? '';
      if (!isPublic && path.includes('/admin/')) throw this.forbidden();
      return true;
    }


    const user = request.user;
    if (!user) throw this.forbidden();

    if (roles?.length) {
      if (!roles.includes(user.role)) throw this.forbidden();
    }

    if (!requiredKeys?.length) return true;

    if (user.role === UserRole.SUPER_ADMIN) return true;
    if (user.role !== UserRole.ADMIN) throw this.forbidden();

    const assignments = await this.userPermissionRepository.find({
      where: { user_id: user.id },
      relations: { permission: true },
    });
    const assignedKeys = new Set(
      assignments
        .map((assignment) => assignment.permission?.key)
        .filter((key): key is string => Boolean(key)),
    );

    if (!requiredKeys.some((key) => assignedKeys.has(key))) throw this.forbidden();
    return true;
  }

  private forbidden(): ForbiddenException {
    return new ForbiddenException({
      code: 'FORBIDDEN',
      message: 'ليس لديك صلاحية لتنفيذ هذا الإجراء',
    });
  }
}
