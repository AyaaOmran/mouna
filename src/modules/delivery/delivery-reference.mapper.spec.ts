import { describe, expect, it } from 'vitest';

import {
  toDeliveryZoneResponse,
  toShippingCountryResponse,
} from './delivery-reference.mapper.js';
import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';

describe('delivery-reference.mapper', () => {
  it('maps DeliveryZone to the OpenAPI shape with numeric fee and string id', () => {
    const zone = Object.assign(new DeliveryZone(), {
      id: 3,
      name: 'منطقة',
      fee: '150.00',
      isActive: true,
    });

    expect(toDeliveryZoneResponse(zone)).toEqual({
      id: '3',
      name: 'منطقة',
      fee: 150,
      is_active: true,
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
});