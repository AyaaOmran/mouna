import { Controller, Get, Param, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { PaymentStatusService } from './payment-status.service.js';

class PaymentIdParam {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) paymentId!: number;
}

@ApiTags('Payments')
@ApiBearerAuth()
@Roles('customer')
@Controller('payments')
export class PaymentStatusController {
  constructor(private readonly payments: PaymentStatusService) {}

  @Get(':paymentId')
  @ApiOperation({ operationId: 'getPayment' })
  get(@Param() params: PaymentIdParam, @Req() request: Request) {
    return this.payments.getForCustomer(params.paymentId, adminActor(request).id);
  }
}
