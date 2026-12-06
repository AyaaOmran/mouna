import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { AdminSubscriptionCancellationsService } from './admin-subscription-cancellations.service.js';
import { RequestId, SubscriptionId, RequestQuery, RefundInput } from './dto/admin-subscription-cancellations.dto.js';

@ApiTags('Admin - Subscriptions')
@ApiBearerAuth()
@Controller('admin')
export class AdminSubscriptionCancellationsController {
  constructor(private readonly cancellations: AdminSubscriptionCancellationsService) {}

  @Get('subscription-cancellation-requests')
  @RequirePermission('subscriptions.view')
  @ApiOperation({ operationId: 'adminListCancellationRequests' })
  list(@Query() query: RequestQuery) {
    return this.cancellations.list(query.page, query.limit, query.status);
  }

  @Post('subscription-cancellation-requests/:requestId/approve')
  @HttpCode(200)
  @RequirePermission('subscriptions.update_delivery_status')
  @ApiOperation({ operationId: 'adminApproveCancellationRequest' })
  approve(@Param() params: RequestId, @Body() input: RefundInput, @Req() request: Request) {
    return this.cancellations.review(params.requestId, adminActor(request).id, input);
  }

  @Post('subscription-cancellation-requests/:requestId/reject')
  @HttpCode(200)
  @RequirePermission('subscriptions.update_delivery_status')
  @ApiOperation({ operationId: 'adminRejectCancellationRequest' })
  reject(@Param() params: RequestId, @Req() request: Request) {
    return this.cancellations.review(params.requestId, adminActor(request).id);
  }

  @Post('subscriptions/:subscriptionId/refunds')
  @RequirePermission('subscriptions.update_delivery_status')
  @ApiOperation({ operationId: 'adminCreateSubscriptionRefund' })
  refund(@Param() params: SubscriptionId, @Body() input: RefundInput, @Req() request: Request) {
    return this.cancellations.refund(params.subscriptionId, adminActor(request).id, input.amount, input.reason);
  }
}
