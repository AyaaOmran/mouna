# ADR-031: Cascading Locations: Country -> City -> Zone

**Status:** Accepted, 6 December 2026. Extends ADR-021.

**Context:** ADR-021 keeps flat seeded `DeliveryZone` and `ShippingCountry` lists with free-text city fields on addresses and shipping details. Checkout and address forms need a closed cascade: local delivery selects City then Delivery Zone; international shipping selects Shipping Country then Shipping City. Fees for international shipping remain at country level. There is still no dashboard CRUD for delivery reference data in v1.

**Decision:**

- **Local delivery:** add an official `cities` table. Add mandatory `delivery_zones.city_id` (FK to `cities`). Zones remain the fee-bearing unit.
- **International shipping:** add `shipping_cities` with mandatory `shipping_country_id` (FK to `shipping_countries`). The list is closed per country (Lebanon, Jordan). Shipping fees stay on `shipping_countries`; cities do not carry fees.
- **Addresses:** `addresses.city_id` is mandatory for **new** addresses. The legacy text column `city` is retained and auto-filled from the selected city's name. Existing rows are backfilled from their delivery zone's city during migration.
- **Order shipping details:** add `order_shipping_details.shipping_city_id` (FK to `shipping_cities`). Keep `recipient_city` text as a snapshot for historical orders and display.
- **No admin CRUD in v1:** `cities`, `shipping_cities`, and the updated zone/country rows stay reference-seed only, same baseline as ADR-021. A dashboard screen needs a later ADR.
- **Backend validation:** a selected delivery zone must belong to the selected city; a selected shipping city must belong to the selected shipping country.
- **Zone naming:** existing zone `name` values are **not** renamed (the reference seed continues to upsert with `ON CONFLICT (name)`). New zone names must be unique and must start with the city name.
- **Public read endpoints:**
  - `GET /cities`
  - `GET /delivery-zones?city_id=` (optional filter; omitting `city_id` still returns all active zones)
  - `GET /shipping-countries/:id/cities`
- **Unpaginated allow-list (ADR-022):** `GET /cities` and `GET /shipping-countries/:id/cities` join the existing unpaginated allow-list alongside delivery zones and shipping countries (endpoints land in later phases).
- **Shipping cities seed:** Lebanon and Jordan `shipping_cities` rows are seeded in Phase 5, not with the local-delivery city/zone seed.

**Consequences:** Schema migrations add `cities`, `shipping_cities`, `delivery_zones.city_id`, `addresses.city_id`, and `order_shipping_details.shipping_city_id`, with backfill of legacy address `city` text from the zone's city. The ADR-025 reference seed gains `City` (and later `ShippingCity`) upserts and zone rows gain `city_id`. Swagger, `DATABASE_DESIGN.md`, delivery-settings and address/shipping feature docs, and checkout validation must follow. ADR-021's nearest-date rule, seeded periods/settings, and no-admin-CRUD rule for periods, countries, and delivery settings remain in force. Implementation is planned in seven phases; Phase 2 covers local `cities` + `delivery_zones.city_id` schema and seed only.
