import { Module } from '@nestjs/common';
import { PlanBoxReferenceService } from './plan-box-reference.service.js';

@Module({
  providers: [PlanBoxReferenceService],
  exports: [PlanBoxReferenceService],
})
export class PlanBoxReferenceModule {}
