import type { City } from './entities/city.entity.js';
import type { DeliveryZone } from './entities/delivery-zone.entity.js';
import type { ShippingCity } from './entities/shipping-city.entity.js';
import type { ShippingCountry } from './entities/shipping-country.entity.js';
import type {
  CityResponse,
  DeliveryZoneResponse,
  ShippingCityResponse,
  ShippingCountryResponse,
} from './delivery-reference.responses.js';

export function toCityResponse(city: City): CityResponse {
  return {
    id: String(city.id),
    name: city.name,
  };
}

export function toDeliveryZoneResponse(
  zone: DeliveryZone,
): DeliveryZoneResponse {
  return {
    id: String(zone.id),
    name: zone.name,
    fee: Number(zone.fee),
    is_active: zone.isActive,
    city_id: String(zone.cityId),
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

export function toShippingCityResponse(city: ShippingCity): ShippingCityResponse {
  return {
    id: String(city.id),
    name: city.name,
    shipping_country_id: String(city.shippingCountryId),
  };
}
