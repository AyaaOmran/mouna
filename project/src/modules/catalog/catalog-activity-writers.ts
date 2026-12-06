import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import { ActivityLogService } from '../identity/activity-log.service.js';
import type { AuthenticatedRequestUser } from '../../common/guards/jwt-auth.guard.js';
import { CategoryActivityWriter } from './admin-categories.controller.js';
import { SeasonActivityWriter } from './admin-seasons.controller.js';
import type { Category } from './entities/category.entity.js';
import type { Season } from './entities/season.entity.js';

function actorId(request: Request): number {
  return (request as Request & { user?: AuthenticatedRequestUser }).user?.id ?? 0;
}

@Injectable()
export class CatalogCategoryActivityWriter extends CategoryActivityWriter {
  constructor(private readonly activity: ActivityLogService) { super(); }
  record(manager: EntityManager, request: Request, entity: Category): Promise<void> {
    return this.activity.record(manager, actorId(request), request.method === 'POST' ? 'category.create' : 'category.update', 'category', entity.id);
  }
}

@Injectable()
export class CatalogSeasonActivityWriter extends SeasonActivityWriter {
  constructor(private readonly activity: ActivityLogService) { super(); }
  record(manager: EntityManager, request: Request, entity: Season): Promise<void> {
    return this.activity.record(manager, actorId(request), request.method === 'POST' ? 'season.create' : 'season.update', 'season', entity.id);
  }
}
