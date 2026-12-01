import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { Request } from 'express';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { CANCELLATION_REQUEST_STATUSES, type CancellationRequestStatus } from './entities/subscription-cancellation-request.entity.js';
import { AdminSubscriptionCancellationsService } from './admin-subscription-cancellations.service.js';

class RequestId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) requestId!: number;
}
class SubscriptionId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) subscriptionId!: number;
}
class RequestQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: CANCELLATION_REQUEST_STATUSES }) @IsOptional() @IsIn(CANCELLATION_REQUEST_STATUSES) status?: CancellationRequestStatus;
}
class RefundInput {
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).amount) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99999999.99) amount!: number;
  @ApiProperty({ maxLength: 1000 }) @Transform(({ obj }) => (obj as Record<string, unknown>).reason) @IsString() @MinLength(1) @MaxLength(1000) reason!: string;
}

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
