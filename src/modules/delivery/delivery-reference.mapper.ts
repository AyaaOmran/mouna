import type { DeliveryZone } from './entities/delivery-zone.entity.js';
import type { ShippingCountry } from './entities/shipping-country.entity.js';
import type {
  DeliveryZoneResponse,
  ShippingCountryResponse,
} from './delivery-reference.responses.js';

export function toDeliveryZoneResponse(
  zone: DeliveryZone,
): DeliveryZoneResponse {
  return {
    id: String(zone.id),
    name: zone.name,
    fee: Number(zone.fee),
    is_active: zone.isActive,
  };
}

export function toShippingCountryResponse(
  country: ShippingCountry,
): ShippingCountryResponse {
  return {
    id: String(country.id),
    name: country.name,
    fee: Number(country.fee),
    is_active: country.isActive,
  };
}