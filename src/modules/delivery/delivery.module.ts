import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CitiesController } from './cities.controller.js';
import { DeliveryAvailabilityController } from './delivery-availability.controller.js';
import { DeliveryAvailabilityService } from './delivery-availability.service.js';
import { DeliveryZonesController } from './delivery-zones.controller.js';
import { DeliveryReferenceService } from './delivery-reference.service.js';
import { Product } from '../catalog/entities/product.entity.js';
import { City } from './entities/city.entity.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { ProductLeadTimeResolver } from './product-lead-time.resolver.js';
import { DeliverySetting } from './entities/delivery-setting.entity.js';
import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCountriesController } from './shipping-countries.controller.js';
import { ShippingCity } from './entities/shipping-city.entity.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      City,
      DeliveryZone,
      ShippingCountry,
      ShippingCity,
      DeliveryPeriod,
      DeliverySetting,
      Product,
    ]),
  ],
  controllers: [
    CitiesController,
    DeliveryZonesController,
    ShippingCountriesController,
    DeliveryAvailabilityController,
  ],
  providers: [
    DeliveryReferenceService,
    DeliveryAvailabilityService,
    ProductLeadTimeResolver,
  ],
  exports: [DeliveryReferenceService, DeliveryAvailabilityService],
})
export class DeliveryModule {}