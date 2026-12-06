import { describe, expect, it } from 'vitest';

import {
  toCityResponse,
  toDeliveryZoneResponse,
  toShippingCityResponse,
  toShippingCountryResponse,
} from './delivery-reference.mapper.js';
import { City } from './entities/city.entity.js';
import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCity } from './entities/shipping-city.entity.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';

describe('delivery-reference.mapper', () => {
  it('maps City to id and name only', () => {
    const city = Object.assign(new City(), {
      id: 7,
      name: 'حلب',
      isActive: true,
    });

    expect(toCityResponse(city)).toEqual({
      id: '7',
      name: 'حلب',
    });
    expect(toCityResponse(city)).not.toHaveProperty('is_active');
  });

  it('maps DeliveryZone to the OpenAPI shape with numeric fee, string ids, and city_id', () => {
    const zone = Object.assign(new DeliveryZone(), {
      id: 3,
      name: 'منطقة',
      fee: '150.00',
      isActive: true,
      cityId: 9,
    });

    expect(toDeliveryZoneResponse(zone)).toEqual({
      id: '3',
      name: 'منطقة',
      fee: 150,
      is_active: true,
      city_id: '9',
    });
  });

  it('maps ShippingCountry to the OpenAPI shape with numeric fee and string id', () => {
    const country = Object.assign(new ShippingCountry(), {
      id: 2,
      name: 'لبنان',
      fee: '2250.00',
      isActive: true,
    });

    expect(toShippingCountryResponse(country)).toEqual({
      id: '2',
      name: 'لبنان',
      fee: 2250,
      is_active: true,
    });
  });

  it('maps ShippingCity to id, name, and shipping_country_id only', () => {
    const city = Object.assign(new ShippingCity(), {
      id: 8,
      name: 'بيروت',
      isActive: true,
      shippingCountryId: 2,
    });

    expect(toShippingCityResponse(city)).toEqual({
      id: '8',
      name: 'بيروت',
      shipping_country_id: '2',
    });
    expect(toShippingCityResponse(city)).not.toHaveProperty('is_active');
  });
});
