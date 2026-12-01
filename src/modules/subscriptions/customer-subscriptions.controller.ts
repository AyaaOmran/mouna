import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { CustomerSubscriptionsService } from './customer-subscriptions.service.js';
import { SUBSCRIPTION_STATUSES, type SubscriptionStatus } from './entities/subscription.entity.js';

function parseId(value: unknown): unknown {
  return typeof value === 'string' || typeof value === 'number' ? Number(value) : value;
}

class CreateSubscriptionDto {
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).plan_id)) @IsInt() @Min(1) @Max(2147483647) plan_id!: number;
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).address_id)) @IsInt() @Min(1) @Max(2147483647) address_id!: number;
  @ApiProperty({ format: 'date' }) @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) start_date!: string;
  @ApiPropertyOptional() @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(({ obj }) => parseId((obj as Record<string, unknown>).payment_method_id)) @IsInt() @Min(1) @Max(2147483647) payment_method_id?: number;
}

class SubscriptionIdParam {
  @Transform(({ obj }) => parseId((obj as Record<string, unknown>).subscriptionId)) @IsInt() @Min(1) @Max(2147483647) subscriptionId!: number;
}

class CancellationRequestDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(({ obj }) => (obj as Record<string, unknown>).reason)
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

class SubscriptionQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: SUBSCRIPTION_STATUSES }) @IsOptional() @IsIn(SUBSCRIPTION_STATUSES) status?: SubscriptionStatus;
}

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
