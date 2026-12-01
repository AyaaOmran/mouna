import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';

import { DeliveryAvailabilityService } from './delivery-availability.service.js';
import type { DeliveryAvailabilityResponse } from './delivery-availability.responses.js';
import { DeliveryAvailabilityQueryDto } from './dto/delivery-availability-query.dto.js';

@ApiTags('Checkout Reference Data')
@Controller('delivery')
export class DeliveryAvailabilityController {
  constructor(
    private readonly deliveryAvailability: DeliveryAvailabilityService,
  ) {}

  @Get('availability')
  @Public()
  @ApiOperation({
    operationId: 'getDeliveryAvailability',
    summary: 'Available local-delivery dates and periods',
    description:
      'Fixed rule from ADR-021: every calendar day is deliverable. A returned date is at least `today + longest lead_time_days` of the requested products and each returned period starts at least `min_preparation_hours` from now. No holiday, capacity or slot check. Window: 14 days default, 60 days maximum.',
  })
  @ApiResponse({ status: 200, description: 'Availability.' })
  @ApiResponse({ status: 422, description: 'Validation failed.' })
  getDeliveryAvailability(
    @Query() query: DeliveryAvailabilityQueryDto,
  ): Promise<DeliveryAvailabilityResponse> {
    return this.deliveryAvailability.getAvailability(query);
  }
}
