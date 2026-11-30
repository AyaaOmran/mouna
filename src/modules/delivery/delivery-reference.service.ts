import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';
import {
  toDeliveryZoneResponse,
  toShippingCountryResponse,
} from './delivery-reference.mapper.js';
import type {
  DeliveryZoneResponse,
  ShippingCountryResponse,
} from './delivery-reference.responses.js';

@Injectable()
export class DeliveryReferenceService {
  constructor(
    @InjectRepository(DeliveryZone)
    private readonly deliveryZones: Repository<DeliveryZone>,
    @InjectRepository(ShippingCountry)
    private readonly shippingCountries: Repository<ShippingCountry>,
  ) {}

  async listActiveDeliveryZones(): Promise<DeliveryZoneResponse[]> {
    const rows = await this.deliveryZones.find({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    return rows.map(toDeliveryZoneResponse);
  }

  async listActiveShippingCountries(): Promise<ShippingCountryResponse[]> {
    const rows = await this.shippingCountries.find({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    return rows.map(toShippingCountryResponse);
  }
}