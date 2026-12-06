import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { AdminSubscriptionsService } from './admin-subscriptions.service.js';
import { SubscriptionId, AdminSubscriptionQuery } from './dto/admin-subscriptions.dto.js';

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
