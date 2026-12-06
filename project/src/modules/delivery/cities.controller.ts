import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';

import { DeliveryReferenceService } from './delivery-reference.service.js';
import type { CityResponse } from './delivery-reference.responses.js';

@ApiTags('Checkout Reference Data')
@Controller('cities')
export class CitiesController {
  constructor(
    private readonly deliveryReference: DeliveryReferenceService,
  ) {}

  @Get()
  @Public()
  @ApiOperation({
    operationId: 'listCities',
    summary: 'List active local-delivery cities',
  })
  @ApiResponse({ status: 200, description: 'Cities.' })
  listCities(): Promise<CityResponse[]> {
    return this.deliveryReference.listActiveCities();
  }
}
