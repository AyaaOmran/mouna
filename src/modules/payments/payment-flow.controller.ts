import { BadRequestException, Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { PaymentFlowService } from './payment-flow.service.js';

function parseId(value: unknown): unknown {
  return typeof value === 'string' || typeof value === 'number' ? Number(value) : value;
}

class PaymentInput {
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).payment_method_id)) @IsInt() @Min(1) @Max(2147483647) payment_method_id!: number;
  @ApiPropertyOptional() @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(({ obj }) => parseId((obj as Record<string, unknown>).order_id)) @IsInt() @Min(1) @Max(2147483647) order_id?: number;
  @ApiPropertyOptional() @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(({ obj }) => parseId((obj as Record<string, unknown>).subscription_id)) @IsInt() @Min(1) @Max(2147483647) subscription_id?: number;
}

@ApiTags('Payments')
@Controller('payments')
export class PaymentFlowController {
  constructor(private readonly payments: PaymentFlowService) {}

  @Post() @Roles('customer') @ApiBearerAuth() @ApiOperation({ operationId: 'createPayment' })
  initiate(@Body() input: PaymentInput, @Req() request: Request) {
    return this.payments.initiate(adminActor(request).id, input);
  }

  @Post('webhook') @Public() @HttpCode(200) @ApiOperation({ operationId: 'paymentWebhook' })
  async webhook(@Req() request: RawBodyRequest<Request>): Promise<void> {
    if (!request.rawBody) throw new BadRequestException({ code: 'BAD_REQUEST', message: 'إشعار الدفع غير صالح' });
    await this.payments.webhook(request.rawBody, request.headers);
  }
}
