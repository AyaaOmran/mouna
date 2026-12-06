import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';

import { DeliveryReferenceService } from './delivery-reference.service.js';
import type {
  ShippingCityResponse,
  ShippingCountryResponse,
} from './delivery-reference.responses.js';
import { ShippingCountryIdParamDto } from './dto/shipping-country-id.param.dto.js';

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

  @Get(':id/cities')
  @Public()
  @ApiOperation({
    operationId: 'listShippingCountryCities',
    summary: 'List active shipping cities for a shipping country',
  })
  @ApiResponse({ status: 200, description: 'Cities.' })
  @ApiResponse({ status: 404, description: 'Country missing or inactive.' })
  @ApiResponse({ status: 422, description: 'Invalid country id.' })
  listShippingCountryCities(
    @Param() params: ShippingCountryIdParamDto,
  ): Promise<ShippingCityResponse[]> {
    return this.deliveryReference.listActiveShippingCitiesForCountry(params.id);
  }
}
