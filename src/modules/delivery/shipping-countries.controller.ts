import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';

import { DeliveryReferenceService } from './delivery-reference.service.js';
import type { ShippingCountryResponse } from './delivery-reference.responses.js';

@ApiTags('Checkout Reference Data')
@Controller('shipping-countries')
export class ShippingCountriesController {
  constructor(
    private readonly deliveryReference: DeliveryReferenceService,
  ) {}

  @Get()
  @Public()
  @ApiOperation({
    operationId: 'listShippingCountries',
    summary: 'List supported shipping countries with predefined fees',
  })
  @ApiResponse({ status: 200, description: 'Countries.' })
  listShippingCountries(): Promise<ShippingCountryResponse[]> {
    return this.deliveryReference.listActiveShippingCountries();
  }
}
