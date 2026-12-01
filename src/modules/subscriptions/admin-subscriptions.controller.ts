import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { AdminSubscriptionsService } from './admin-subscriptions.service.js';
import { SUBSCRIPTION_STATUSES, type SubscriptionStatus } from './entities/subscription.entity.js';

class SubscriptionId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) subscriptionId!: number;
}

class AdminSubscriptionQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: SUBSCRIPTION_STATUSES }) @IsOptional() @IsIn(SUBSCRIPTION_STATUSES) status?: SubscriptionStatus;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) plan_id?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grandma_id?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) customer_id?: number;
}

@ApiTags('Admin - Subscriptions')
@ApiBearerAuth()
@Controller('admin/subscriptions')
export class AdminSubscriptionsController {
  constructor(private readonly subscriptions: AdminSubscriptionsService) {}

  @Get() @RequirePermission('subscriptions.view') @ApiOperation({ operationId: 'adminListSubscriptions' })
  list(@Query() query: AdminSubscriptionQuery) {
    return this.subscriptions.list(query.page, query.limit, query);
  }

  @Get(':subscriptionId') @RequirePermission('subscriptions.view') @ApiOperation({ operationId: 'adminGetSubscription' })
  detail(@Param() params: SubscriptionId) {
    return this.subscriptions.detail(params.subscriptionId);
  }
}
