import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { DeliveryPeriod } from './entities/delivery-period.entity.js';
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
    @InjectRepository(DeliveryPeriod)
    private readonly deliveryPeriods: Repository<DeliveryPeriod>,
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

  /** Active zone for checkout fee resolution; inactive or missing yields null. */
  async findActiveDeliveryZone(id: number): Promise<DeliveryZone | null> {
    const zone = await this.deliveryZones.findOne({ where: { id } });
    if (!zone?.isActive) {
      return null;
    }
    return zone;
  }

  /** Active country for checkout fee resolution; inactive or missing yields null. */
  async findActiveShippingCountry(id: number): Promise<ShippingCountry | null> {
    const country = await this.shippingCountries.findOne({ where: { id } });
    if (!country?.isActive) {
      return null;
    }
    return country;
  }

  async findDeliveryPeriod(id: number): Promise<DeliveryPeriod | null> {
    return this.deliveryPeriods.findOne({ where: { id } });
  }

  deliveryPeriodToSlice(period: DeliveryPeriod) {
    const start = period.startTime.length === 5 ? period.startTime : period.startTime.slice(0, 5);
    const end = period.endTime.length === 5 ? period.endTime : period.endTime.slice(0, 5);
    return {
      id: String(period.id),
      name: period.name,
      start_time: start,
      end_time: end,
    };
  }
}