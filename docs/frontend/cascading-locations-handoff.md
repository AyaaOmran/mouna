# Frontend handoff — Cascading locations (ADR-031)

Contract version: **3.6.0** (`docs/api/swagger.yaml`). Base path: `/api/v1`.

This is a **breaking** contract for address and shipping checkout request bodies. Additive list endpoints and response fields ship in the same version. No new admin screens; cities, zones, countries, and shipping cities stay seed-only.

## a) What changed

| Area | Change | Breaking? |
|---|---|---|
| `GET /cities` | New public list of active local-delivery cities (`id ASC`, unpaginated) | Additive |
| `GET /delivery-zones?city_id=` | Optional filter; unknown/inactive city → `200 []` | Additive (omit still returns all zones) |
| Zone response | Includes `city_id` | Additive |
| `GET /shipping-countries/{id}/cities` | New public list of active shipping cities for one country | Additive |
| Address create/update (`POST`/`PUT /me/addresses`) | Requires `city_id`; free-text `city` rejected | **Breaking** |
| Address response | Includes `city_id`; `city` remains a server-derived text snapshot | Additive field; request shape breaks |
| Shipping checkout (`shipping` on preview/create) | Requires `shipping_city_id`; free-text `recipient_city` rejected | **Breaking** |
| Order shipping response | Includes `shipping_city_id` (nullable on legacy rows) | Additive |
| Shipping fee | Still country-level (Lebanon `2250.00`, Jordan `3000.00`) | Unchanged |

## b) Dropdown flows

### Address form — City → Zone

1. On form open, call `GET /api/v1/cities`. Populate the city dropdown from the array (`id`, `name`).
2. When the user selects a city, call `GET /api/v1/delivery-zones?city_id={selectedCityId}`. Populate the zone dropdown.
3. **When the city changes:** clear the selected zone (and any dependent UI). Reload zones for the new `city_id`. Do not keep a zone id from the previous city.
4. Submit create/update with `city_id` + `delivery_zone_id` (and street, phone, optional access_details / is_default). Do **not** send `city` text.
5. `GET /delivery-zones` without `city_id` still returns every active zone. Prefer the filtered call for the cascade UI.

### Shipping checkout — Country → City

1. Call `GET /api/v1/shipping-countries`. Show country name and fee (Lebanon `2250.00`, Jordan `3000.00`).
2. When the user selects a country, call `GET /api/v1/shipping-countries/{countryId}/cities`. Populate the city dropdown.
3. **When the country changes:** clear the selected shipping city. Reload cities for the new country. Do not keep a city id from the previous country.
4. Submit shipping checkout with `shipping_country_id` + `shipping_city_id` (plus recipient fields and `preferred_send_date`). Do **not** send `recipient_city` text; the API stores the city name as the snapshot.
5. Unknown or inactive country on the cities list → `404 SHIPPING_COUNTRY_NOT_FOUND`.

## c) Request / response examples

Ids are strings. Values below use real seed names and fees; replace numeric ids with whatever the list endpoints return after seed.

### List cities

`GET /api/v1/cities`

```json
[
  { "id": "1", "name": "دمشق" },
  { "id": "2", "name": "ريف دمشق" },
  { "id": "3", "name": "حلب" },
  { "id": "4", "name": "حمص" },
  { "id": "5", "name": "حماة" },
  { "id": "6", "name": "اللاذقية" },
  { "id": "7", "name": "طرطوس" }
]
```

### Zones by city

`GET /api/v1/delivery-zones?city_id=1`

```json
[
  {
    "id": "1",
    "name": "دمشق - وسط المدينة (المالكي، أبو رمانة، المزة، الشعلان)",
    "fee": "150.00",
    "is_active": true,
    "city_id": "1"
  },
  {
    "id": "2",
    "name": "دمشق - المناطق الشرقية والشمالية (برزة، ركن الدين، التجارة، القصاع)",
    "fee": "200.00",
    "is_active": true,
    "city_id": "1"
  }
]
```

### Create address

`POST /api/v1/me/addresses` (Bearer customer token)

```json
{
  "city_id": "1",
  "delivery_zone_id": "1",
  "street": "شارع أبو رمانة، بناء 12",
  "phone": "+963991234567",
  "access_details": "الطابق الثالث",
  "is_default": true
}
```

Example `201` body (shape):

```json
{
  "id": "10",
  "city_id": "1",
  "city": "دمشق",
  "delivery_zone_id": "1",
  "street": "شارع أبو رمانة، بناء 12",
  "access_details": "الطابق الثالث",
  "phone": "+963991234567",
  "is_default": true,
  "created_at": "2026-12-06T01:00:00.000Z",
  "updated_at": "2026-12-06T01:00:00.000Z"
}
```

### Update address

`PUT /api/v1/me/addresses/{addressId}` — same body shape as create (`AddressInput`). If the address is already used by an order/subscription, the response `id` may be a **new** id; use the returned id.

### Shipping cities by country

`GET /api/v1/shipping-countries/1/cities` (Lebanon after seed)

```json
[
  { "id": "1", "name": "بيروت", "shipping_country_id": "1" },
  { "id": "2", "name": "طرابلس", "shipping_country_id": "1" },
  { "id": "3", "name": "صيدا", "shipping_country_id": "1" }
]
```

Jordan cities include `عمّان`, `إربد`, `الزرقاء`, … (10 cities). Country fee remains `3000.00`.

### Shipping checkout

`POST /api/v1/orders/preview` or `POST /api/v1/orders` with `order_type: "shipping"`:

```json
{
  "order_type": "shipping",
  "items": [{ "product_id": "42", "quantity": 1 }],
  "shipping": {
    "shipping_country_id": "1",
    "shipping_city_id": "1",
    "recipient_name": "سارة أحمد",
    "recipient_phone": "+96170123456",
    "recipient_address": "بيروت، الحمرا، شارع بليس",
    "preferred_send_date": "2026-12-20",
    "shipping_notes": "اتصال قبل التسليم"
  },
  "payment_method_id": "2"
}
```

(`payment_method_id` is required on create, not on preview.) Shipping fee snapshotted from the country (Lebanon `2250.00`). Response `shipping.recipient_city` is the derived name (e.g. `"بيروت"`); `shipping.shipping_city_id` is `"1"` on new orders.

## d) Error codes — where they appear

### Addresses — top-level `error.code`

HTTP **422** (unless noted). Show `error.message` (Arabic) to the user; use `error.code` for branching.

| Code | When | Typical UX |
|---|---|---|
| `VALIDATION_ERROR` | Missing/invalid fields, or legacy free-text `city` sent (`forbidNonWhitelisted`) | Highlight fields; tell user to pick city/zone from lists |
| `CITY_NOT_FOUND` | `city_id` unknown or inactive | Refresh cities; ask to re-select |
| `ZONE_NOT_FOUND` | `delivery_zone_id` unknown or inactive | Refresh zones for the city |
| `ZONE_CITY_MISMATCH` | Zone does not belong to the selected city | Clear zone; reload zones for city |
| `ADDRESS_LIMIT_REACHED` | Sixth active address (**409**) | Show the five-address limit message |

### Shipping checkout — under `ORDER_VALIDATION_FAILED`

Top-level `error.code` is always `ORDER_VALIDATION_FAILED`. Read **`error.details[].code`** (and `field` / Arabic `message`).

| `details[].code` | Field (typical) | When | Typical UX |
|---|---|---|---|
| `COUNTRY_NOT_SUPPORTED` | `shipping.shipping_country_id` | Country missing/inactive | Refresh countries |
| `SHIPPING_CITY_NOT_FOUND` | `shipping.shipping_city_id` | City missing/inactive | Refresh cities for country |
| `CITY_COUNTRY_MISMATCH` | `shipping.shipping_city_id` | City not in selected country | Clear city; reload for country |
| `VALIDATION_ERROR` (top-level, not under ORDER_…) | DTO layer | Free-text `recipient_city` sent, or other DTO issues | Remove text city; use `shipping_city_id` |

Example shipping business failure:

```json
{
  "error": {
    "code": "ORDER_VALIDATION_FAILED",
    "message": "تعذر إتمام الطلب",
    "details": [
      {
        "field": "shipping.shipping_city_id",
        "code": "CITY_COUNTRY_MISMATCH",
        "message": "مدينة الشحن لا تنتمي إلى بلد الشحن المحدد."
      }
    ]
  }
}
```

## e) Notes

- All resource **ids are strings** in JSON (integer PKs serialized as strings).
- Old clients that still send free-text `city` or `recipient_city` get **422** (`VALIDATION_ERROR` via `forbidNonWhitelisted`).
- Legacy orders may have `shipping.shipping_city_id = null` with a free-text `recipient_city` snapshot for display only.
- `GET /delivery-zones` without `city_id` still returns all active zones.
- Shipping fee is per **country**, not per city.
- No admin CRUD for these reference lists in v1.

## f) Frontend checklist

- [ ] Load cities before zones on the address form; reset zone when city changes.
- [ ] Send `city_id` + `delivery_zone_id`; never send `city` text.
- [ ] Load shipping countries, then cities for the selected country; reset city when country changes.
- [ ] Send `shipping_country_id` + `shipping_city_id`; never send `recipient_city` text.
- [ ] Treat address errors via top-level `error.code`; shipping city/country errors via `details[].code` under `ORDER_VALIDATION_FAILED`.
- [ ] Display Arabic `message` strings as returned.
- [ ] Handle nullable `shipping_city_id` when rendering old orders.
- [ ] Keep using string ids everywhere.
- [ ] Point the client at contract **3.6.0**.
