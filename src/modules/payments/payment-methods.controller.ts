import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';

import { PaymentMethodsService } from './payment-methods.service.js';
import type { PaymentMethodResponse } from './payment-method.responses.js';

@ApiTags('Checkout Reference Data')
@Controller('payment-methods')
export class PaymentMethodsController {
  constructor(private readonly paymentMethods: PaymentMethodsService) {}

  @Get()
  @Public()
  @ApiOperation({
    operationId: 'listPaymentMethods',
    summary: 'List active payment methods',
    description:
      'Cash on delivery is for regular or scheduled orders only. Everything else is electronic (§5).',
  })
  @ApiResponse({ status: 200, description: 'Methods.' })
  listPaymentMethods(): Promise<PaymentMethodResponse[]> {
    return this.paymentMethods.listActivePaymentMethods();
  }
}
