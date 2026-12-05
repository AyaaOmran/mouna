import { Body, Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { ActivityLogService, adminActor } from '../identity/activity-log.service.js';
import { AdminSubscriptionDeliveriesService } from './admin-subscription-deliveries.service.js';
import { DeliveryId, DeliveryQuery, DeliveryUpdate } from './dto/admin-subscription-deliveries.dto.js';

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
