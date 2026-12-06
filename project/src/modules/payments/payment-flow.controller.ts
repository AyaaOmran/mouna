import { BadRequestException, Body, Controller, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { PAYMENT_TRANSACTION_STATUSES } from './enums/payment-transaction-status.enum.js';
import { PaymentFlowService } from './payment-flow.service.js';

function parseId(value: unknown): unknown {
  return typeof value === 'string' || typeof value === 'number' ? Number(value) : value;
}

class PaymentInput {
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).payment_method_id)) @IsInt() @Min(1) @Max(2147483647) payment_method_id!: number;
  @ApiPropertyOptional() @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(({ obj }) => parseId((obj as Record<string, unknown>).order_id)) @IsInt() @Min(1) @Max(2147483647) order_id?: number;
  @ApiPropertyOptional() @ValidateIf((_object, value: unknown) => value !== undefined) @Transform(({ obj }) => parseId((obj as Record<string, unknown>).subscription_id)) @IsInt() @Min(1) @Max(2147483647) subscription_id?: number;
}

class PaymentInitiationResponse {
  @ApiProperty({
    type: 'object',
    required: ['id', 'status'],
    properties: {
      id: { type: 'integer' },
      status: { type: 'string', enum: [...PAYMENT_TRANSACTION_STATUSES] },
    },
    additionalProperties: true,
  })
  transaction!: object;

  @ApiProperty({ type: 'string', format: 'uri', nullable: true })
  payment_url!: string | null;

  @ApiProperty({
    type: 'object',
    nullable: true,
    properties: { payment_url: { type: 'string', format: 'uri' } },
    additionalProperties: true,
  })
  gateway_action!: Record<string, unknown> | null;
}

@ApiTags('Payments')
@Controller('payments')
export class PaymentFlowController {
  constructor(private readonly payments: PaymentFlowService) {}

  @Post() @Roles('customer') @ApiBearerAuth() @ApiOperation({ operationId: 'createPayment' })
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: PaymentInitiationResponse, description: 'Payment transaction created.' })
  @ApiOkResponse({ type: PaymentInitiationResponse, description: 'Mock payment completed or pending payment session resumed.' })
  async initiate(@Body() input: PaymentInput, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.payments.initiate(adminActor(request).id, input);
    response.status(result.simulated || result.resumed ? 200 : 201);
    return result.body;
  }

  @Post('webhook') @Public() @HttpCode(200) @ApiOperation({ operationId: 'paymentWebhook' })
  async webhook(@Req() request: RawBodyRequest<Request>): Promise<void> {
    if (!request.rawBody) throw new BadRequestException({ code: 'BAD_REQUEST', message: 'إشعار الدفع غير صالح' });
    await this.payments.webhook(request.rawBody, request.headers);
  }
}
