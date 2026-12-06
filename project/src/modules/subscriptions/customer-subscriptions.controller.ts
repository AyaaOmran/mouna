import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { CustomerSubscriptionsService } from './customer-subscriptions.service.js';
import { CreateSubscriptionDto, SubscriptionIdParam, CancellationRequestDto, SubscriptionQuery } from './dto/customer-subscriptions.dto.js';

@ApiTags('Subscriptions')
@ApiBearerAuth()
@Roles('customer')
@Controller('subscriptions')
export class CustomerSubscriptionsController {
  constructor(private readonly subscriptions: CustomerSubscriptionsService) {}

  @Get()
  @ApiOperation({ operationId: 'listMySubscriptions' })
  list(@Query() query: SubscriptionQuery, @Req() request: Request) {
    return this.subscriptions.list(adminActor(request).id, query.page, query.limit, query.status);
  }

  @Get(':subscriptionId')
  @ApiOperation({ operationId: 'getMySubscription' })
  detail(@Param() params: SubscriptionIdParam, @Req() request: Request) {
    return this.subscriptions.detail(adminActor(request).id, params.subscriptionId);
  }

  @Post()
  @ApiOperation({ operationId: 'createSubscription' })
  create(@Body() input: CreateSubscriptionDto, @Req() request: Request) {
    return this.subscriptions.create(adminActor(request).id, input);
  }

  @Post(':subscriptionId/cancellation-requests')
  @ApiOperation({ operationId: 'requestSubscriptionCancellation' })
  requestCancellation(@Param() params: SubscriptionIdParam, @Body() input: CancellationRequestDto, @Req() request: Request) {
    return this.subscriptions.requestCancellation(adminActor(request).id, params.subscriptionId, input?.reason);
  }
}
