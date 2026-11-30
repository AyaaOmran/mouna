import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DeliveryAvailabilityController } from './delivery-availability.controller.js';
import { DeliveryAvailabilityService } from './delivery-availability.service.js';
import { DeliveryZonesController } from './delivery-zones.controller.js';
import { DeliveryReferenceService } from './delivery-reference.service.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { DeliverySetting } from './entities/delivery-setting.entity.js';
import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCountriesController } from './shipping-countries.controller.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DeliveryZone,
      ShippingCountry,
      DeliveryPeriod,
      DeliverySetting,
    ]),
  ],
  controllers: [
    DeliveryZonesController,
    ShippingCountriesController,
    DeliveryAvailabilityController,
  ],
  providers: [DeliveryReferenceService, DeliveryAvailabilityService],
  exports: [DeliveryReferenceService, DeliveryAvailabilityService],
})
export class DeliveryModule {}