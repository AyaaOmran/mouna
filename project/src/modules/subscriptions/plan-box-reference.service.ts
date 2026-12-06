import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { SubscriptionPlan } from './entities/subscription-plan.entity.js';

@Injectable()
export class PlanBoxReferenceService {
  isReferenced(manager: EntityManager, boxId: number): Promise<boolean> {
    return manager.getRepository(SubscriptionPlan).existsBy({ box_id: boxId });
  }
}
