/** OpenAPI `City` item (listCities). */
export type CityResponse = {
  id: string;
  name: string;
};

/** OpenAPI `DeliveryZone` item (listDeliveryZones). */
export type DeliveryZoneResponse = {
  id: string;
  name: string;
  fee: number;
  is_active: boolean;
  city_id: string;
};

/** OpenAPI `ShippingCountry` item (listShippingCountries). */
export type ShippingCountryResponse = {
  id: string;
  name: string;
  fee: number;
  is_active: boolean;
};

/** OpenAPI `ShippingCity` item (listShippingCountryCities). */
export type ShippingCityResponse = {
  id: string;
  name: string;
  shipping_country_id: string;
};
