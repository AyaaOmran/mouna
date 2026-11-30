import { ForbiddenException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { AuthenticatedRequestUser } from '../../common/guards/jwt-auth.guard.js';
import { UserPermission } from './entities/user-permission.entity.js';
import { UserRole } from './entities/user.entity.js';

export type RequireFieldPermission = (manager: EntityManager, key: string) => Promise<void>;

export function adminFieldPermissions(actor: AuthenticatedRequestUser): RequireFieldPermission {
  return async (manager, key) => {
    if (actor.role === UserRole.SUPER_ADMIN) return;
    if (actor.role === UserRole.ADMIN && await manager.getRepository(UserPermission).existsBy({
      user_id: actor.id, permission: { key },
    })) return;
    throw new ForbiddenException({ code: 'FORBIDDEN', message: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
  };
}
