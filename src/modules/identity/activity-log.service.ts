import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Request } from 'express';
import type { AuthenticatedRequestUser } from '../../common/guards/jwt-auth.guard.js';
import { ActivityLog } from './entities/activity-log.entity.js';

export function adminActor(request: Request): AuthenticatedRequestUser {
  const actor = (request as Request & { user?: AuthenticatedRequestUser }).user;
  if (!actor) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تسجيل الدخول مطلوب' });
  return actor;
}

@Injectable()
export class ActivityLogService {
  async record(manager: EntityManager, actorId: number, action: string, entityType: string, entityId: number): Promise<void> {
    if (!Number.isInteger(actorId) || actorId <= 0) throw new Error('An authenticated actor is required');
    const repository = manager.getRepository(ActivityLog);
    await repository.save(repository.create({ user_id: actorId, action, entity_type: entityType, entity_id: entityId }));
  }
}
