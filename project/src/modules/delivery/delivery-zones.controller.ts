import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';

import { DeliveryReferenceService } from './delivery-reference.service.js';
import type { DeliveryZoneResponse } from './delivery-reference.responses.js';
import { ListDeliveryZonesQueryDto } from './dto/list-delivery-zones-query.dto.js';

@ApiTags('Checkout Reference Data')
@Controller('delivery-zones')
export class DeliveryZonesController {
  constructor(
    private readonly deliveryReference: DeliveryReferenceService,
  ) {}

  @Get()
  @Public()
  @ApiOperation({
    operationId: 'listDeliveryZones',
    summary: 'List active service zones with fees',
  })
  @ApiResponse({ status: 200, description: 'Zones.' })
  listDeliveryZones(
    @Query() query: ListDeliveryZonesQueryDto,
  ): Promise<DeliveryZoneResponse[]> {
    return this.deliveryReference.listActiveDeliveryZones(query.city_id);
  }
}
