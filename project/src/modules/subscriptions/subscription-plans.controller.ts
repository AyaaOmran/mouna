import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { ActivityLogService, adminActor } from '../identity/activity-log.service.js';
import { SubscriptionPlansService } from './subscription-plans.service.js';
import { PlanId, PublicPlanQuery, AdminPlanQuery, PlanDto } from './dto/subscription-plans.dto.js';

@ApiTags('Subscriptions')
@Public()
@Controller('subscription-plans')
export class PublicSubscriptionPlansController {
  constructor(private readonly plans: SubscriptionPlansService) {}

  @Get() @ApiOperation({ operationId: 'listSubscriptionPlans' })
  list(@Query() query: PublicPlanQuery) {
    return this.plans.list(query.page, query.limit, query, true);
  }

  @Get(':planId') @ApiOperation({ operationId: 'getSubscriptionPlan' })
  get(@Param() params: PlanId) {
    return this.plans.get(params.planId, true);
  }
}

@ApiTags('Admin - Subscriptions')
@ApiBearerAuth()
@Controller('admin/subscription-plans')
export class AdminSubscriptionPlansController {
  constructor(private readonly plans: SubscriptionPlansService, private readonly activity: ActivityLogService) {}

  @Get() @RequirePermission('subscriptions.view') @ApiOperation({ operationId: 'adminListPlans' })
  list(@Query() query: AdminPlanQuery) {
    return this.plans.list(query.page, query.limit, query, false);
  }

  @Get(':planId') @RequirePermission('subscriptions.view') @ApiOperation({ operationId: 'adminGetPlan' })
  get(@Param() params: PlanId) {
    return this.plans.get(params.planId, false);
  }

  @Post() @RequirePermission('subscriptions.manage_plans') @ApiOperation({ operationId: 'adminCreatePlan' })
  create(@Body() input: PlanDto, @Req() request: Request) {
    return this.plans.save(input, (manager, plan, action) => this.activity.record(manager, adminActor(request).id, action, 'subscription_plan', plan.id));
  }

  @Put(':planId') @RequirePermission('subscriptions.manage_plans') @ApiOperation({ operationId: 'adminUpdatePlan' })
  update(@Param() params: PlanId, @Body() input: PlanDto, @Req() request: Request) {
    return this.plans.save(input, (manager, plan, action) => this.activity.record(manager, adminActor(request).id, action, 'subscription_plan', plan.id), params.planId);
  }

  @Delete(':planId') @HttpCode(204) @RequirePermission('subscriptions.manage_plans') @ApiOperation({ operationId: 'adminDeletePlan' })
  remove(@Param() params: PlanId, @Req() request: Request) {
    return this.plans.remove(params.planId, (manager, plan, action) => this.activity.record(manager, adminActor(request).id, action, 'subscription_plan', plan.id));
  }
}
