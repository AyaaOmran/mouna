import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { ActivityLogService, adminActor } from '../identity/activity-log.service.js';
import { SubscriptionPlansService } from './subscription-plans.service.js';
import type { PlanInput } from './subscription-plans.service.js';

class PlanId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) planId!: number;
}

class PublicPlanQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: ['weekly', 'seasonal'] }) @IsOptional() @IsIn(['weekly', 'seasonal']) plan_type?: 'weekly' | 'seasonal';
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grandma_id?: number;
}

class AdminPlanQuery extends PublicPlanQuery {
  @ApiPropertyOptional({ enum: ['active', 'unavailable'] }) @IsOptional() @IsIn(['active', 'unavailable']) availability_status?: 'active' | 'unavailable';
}

class PlanDto implements PlanInput {
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).grandma_id)) @IsInt() @Min(1) @Max(2147483647) grandma_id!: number;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).season_id)) @IsInt() @Min(1) @Max(2147483647) season_id?: number | null;
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).box_id)) @IsInt() @Min(1) @Max(2147483647) box_id!: number;
  @ApiProperty({ enum: ['weekly', 'seasonal'] }) @IsIn(['weekly', 'seasonal']) plan_type!: 'weekly' | 'seasonal';
  @ApiProperty({ maxLength: 200 }) @Transform(({ obj }) => (obj as Record<string, unknown>).name) @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @ApiPropertyOptional() @ValidateIf((_object, value: unknown) => value !== undefined) @IsUrl({ require_protocol: true, require_tld: false }) image_url?: string;
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).price) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(99999999.99) price!: number;
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).duration_days) @IsInt() @Min(1) @Max(2147483647) duration_days!: number;
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).deliveries_count) @IsInt() @Min(1) @Max(2147483647) deliveries_count!: number;
  @ApiProperty({ enum: ['active', 'unavailable'] }) @IsIn(['active', 'unavailable']) availability_status!: 'active' | 'unavailable';
}

function parseId(value: unknown): unknown {
  return typeof value === 'string' || typeof value === 'number' ? Number(value) : value;
}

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
