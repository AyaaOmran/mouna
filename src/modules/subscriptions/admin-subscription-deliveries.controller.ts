import { Body, Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import type { Request } from 'express';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { ActivityLogService, adminActor } from '../identity/activity-log.service.js';
import { SUBSCRIPTION_DELIVERY_STATUSES, type SubscriptionDeliveryStatus } from './entities/subscription-delivery.entity.js';
import { AdminSubscriptionDeliveriesService } from './admin-subscription-deliveries.service.js';

class DeliveryId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) deliveryId!: number;
}

class DeliveryQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: SUBSCRIPTION_DELIVERY_STATUSES }) @IsOptional() @IsIn(SUBSCRIPTION_DELIVERY_STATUSES) status?: SubscriptionDeliveryStatus;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) subscription_id?: number;
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date_from?: string;
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date_to?: string;
}

class DeliveryUpdate {
  @ApiProperty({ enum: ['preparing', 'delivered', 'cancelled'] })
  @IsIn(['preparing', 'delivered', 'cancelled'])
  status!: 'preparing' | 'delivered' | 'cancelled';
}

@ApiTags('Admin - Subscriptions')
@ApiBearerAuth()
@Controller('admin/subscription-deliveries')
export class AdminSubscriptionDeliveriesController {
  constructor(private readonly deliveries: AdminSubscriptionDeliveriesService, private readonly activity: ActivityLogService) {}

  @Get() @RequirePermission('subscriptions.view_deliveries') @ApiOperation({ operationId: 'adminListSubscriptionDeliveries' })
  list(@Query() query: DeliveryQuery) {
    return this.deliveries.list(query.page, query.limit, query);
  }

  @Patch(':deliveryId') @RequirePermission('subscriptions.update_delivery_status') @ApiOperation({ operationId: 'adminUpdateSubscriptionDelivery' })
  update(@Param() params: DeliveryId, @Body() input: DeliveryUpdate, @Req() request: Request) {
    return this.deliveries.update(params.deliveryId, input.status, (manager, delivery) =>
      this.activity.record(manager, adminActor(request).id, 'subscription_delivery.update', 'subscription_delivery', delivery.id));
  }
}
