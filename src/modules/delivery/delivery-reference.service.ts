import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { City } from './entities/city.entity.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCity } from './entities/shipping-city.entity.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';
import {
  toCityResponse,
  toDeliveryZoneResponse,
  toShippingCityResponse,
  toShippingCountryResponse,
} from './delivery-reference.mapper.js';
import type {
  CityResponse,
  DeliveryZoneResponse,
  ShippingCityResponse,
  ShippingCountryResponse,
} from './delivery-reference.responses.js';

@Injectable()
export class DeliveryReferenceService {
  constructor(
    @InjectRepository(City)
    private readonly cities: Repository<City>,
    @InjectRepository(DeliveryZone)
    private readonly deliveryZones: Repository<DeliveryZone>,
    @InjectRepository(ShippingCountry)
    private readonly shippingCountries: Repository<ShippingCountry>,
    @InjectRepository(ShippingCity)
    private readonly shippingCities: Repository<ShippingCity>,
    @InjectRepository(DeliveryPeriod)
    private readonly deliveryPeriods: Repository<DeliveryPeriod>,
  ) {}

  async listActiveCities(): Promise<CityResponse[]> {
    const rows = await this.cities.find({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    return rows.map(toCityResponse);
  }

  async listActiveDeliveryZones(
    cityId?: number,
  ): Promise<DeliveryZoneResponse[]> {
    if (cityId !== undefined) {
      const city = await this.cities.findOne({
        where: { id: cityId, isActive: true },
      });
      if (!city) {
        return [];
      }
      const rows = await this.deliveryZones.find({
        where: { isActive: true, cityId },
        order: { id: 'ASC' },
      });
      return rows.map(toDeliveryZoneResponse);
    }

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

  async listActiveShippingCitiesForCountry(
    shippingCountryId: number,
  ): Promise<ShippingCityResponse[]> {
    const country = await this.shippingCountries.findOne({
      where: { id: shippingCountryId, isActive: true },
    });
    if (!country) {
      throw new NotFoundException({
        code: 'SHIPPING_COUNTRY_NOT_FOUND',
        message: 'بلد الشحن غير موجود أو غير نشط.',
      });
    }

    const rows = await this.shippingCities.find({
      where: { isActive: true, shippingCountryId },
      order: { id: 'ASC' },
    });
    return rows.map(toShippingCityResponse);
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

  /** Shipping city by id for checkout; inactive or missing yields null. */
  async findShippingCity(id: number): Promise<ShippingCity | null> {
    return this.shippingCities.findOne({ where: { id } });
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
