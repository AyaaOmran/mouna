# Delivery reference data

## 1. Feature overview

Delivery zones with fixed fees, a fixed period list, supported shipping countries with fixed fees, and one preparation setting are prepared before launch. There is no admin CRUD for them.

## 2. Scope

In: seeded reference data, the public read endpoints, and the nearest-delivery-date calculation. Out: holiday calendars, weekday slot tables, shipping-company accounts, operational settings pages, driver assignment, and capacity limits.

## 3. User roles

Guest and customer read active zones, countries, periods, and availability. No admin writes in v1.

## 4. Permissions

The public GETs are open. There is no `delivery` function key and no admin route.

## 5. Business rules

A local order uses an active zone and its fixed `fee`. A shipping order uses an active country and its fixed `fee`. Fees are snapshotted on the order.

The nearest-date rule (ADR-021): a date is deliverable when at least one active period starts at least `min_preparation_hours` after the current time and the date is not earlier than `today + the longest lead_time_days` in the order. Every calendar day is deliverable. There is no holiday exclusion and no capacity check. A non-scheduled order gets the earliest deliverable date and its first qualifying period.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Checkout reads zones, countries, and availability. Before launch, a data migration inserts the `DeliverySetting` singleton and an idempotent reference seed upserts zones, periods, and countries (ADR-025).

## 7. Related entities

DeliveryZone, DeliveryPeriod, DeliverySetting, ShippingCountry.

## 8. Related endpoints

Public reference GETs (global prefix `/api/v1`):

| Route | Status |
|---|---|
| `GET /delivery-zones` | Implemented (Stage 5) |
| `GET /shipping-countries` | Implemented (Stage 5) |
| `GET /payment-methods` | Implemented (Stage 5; `PaymentsModule`) |
| `GET /delivery/availability` | Implemented (Stage 6); product lead time wired — **Verified** pending E2E (Q22) |

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml) contract 3.0.0.

## 9. Validation

Fee is `numeric(10,2)`. `start_time` is before `end_time`. `min_preparation_hours` is a non-negative integer. Deactivated rows cannot be used for new orders.

## 10. Security requirements

Deactivated rows disappear from public lists and fail checkout validation.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Availability is a small in-memory calculation over the seeded rows for the requested window. Do not cache it in Redis in v1.

## 12. Background jobs

None.

## 13. Edge cases

Changing a zone or country fee does not rewrite existing order snapshots.

**Availability window and listing (implemented; ADR-021 + team-approved rules):**

- Default: **14 inclusive calendar days** when `date_from` and `date_to` are omitted, starting at `max(Damascus today, min_date)`.
- **Neither** query bound: as default above.
- **`date_from` only:** 14 inclusive days from `date_from`.
- **`date_to` only:** 14 inclusive days ending at `date_to`.
- **Both** bounds: exact inclusive range; **maximum 60** inclusive days (`422` when exceeded).
- **`date_from` before `min_date`:** clamp listing to dates `≥ min_date` (200, not 422). Listed day count may be fewer than 14 when the raw window starts before the lead floor.
- **Timezone:** `Asia/Damascus` for calendar `today`, `min_date`, and period start datetime.
- **Preparation:** each returned period’s start (date + wall time) must be `≥ now + min_preparation_hours` from `DeliverySetting`.
- **Empty periods:** dates with zero qualifying periods appear with `periods: []`.
- **Period order:** `id ASC` within each date.
- **`earliest`:** first qualifying date and first qualifying period by that order; **nullable** when none qualify in the window.
- **`min_date`:** `Damascus today + maxLeadTimeDays`, where `maxLeadTimeDays` is the maximum `lead_time_days` among persisted products matching the requested `product_ids` (ADR-021). Invalid or missing ids contribute `0`. Omitted `product_ids` yields `maxLeadTimeDays = 0`. Product **status** is not filtered unless a future business rule says otherwise (Q22 policy note).

## 14. Failure scenarios

An inactive zone or country at checkout is 422. A date earlier than the lead-time floor is 422.

## 15. Acceptance criteria

Availability never returns a date before the lead-time floor or a period that starts too soon. No `/admin/delivery-*`, `/admin/holidays`, `/admin/shipping-*`, or `/admin/settings/delivery` path exists.

## 16. Testing requirements

Unit: nearest-date calculation across the lead-time floor and the preparation minimum. Integration: inactive zone rejected at checkout.

**Executed for availability (November 2026):**

| Command | Result |
|---|---|
| `npx vitest run src/modules/delivery` | 31 passed (calculator, window, DTO, service, controller, Stage 5 reference tests) |
| `npx vitest run --config ./vitest.config.e2e.ts test/delivery-availability.e2e-spec.ts` | 9 passed on `mouna_test` |
| `npm run build` | Exit 0 |

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md). Product-aware lead time is implemented; **Verified** for availability waits on the real-product E2E in `test/delivery-availability.e2e-spec.ts` (Q22).

## 17. Implementation status

**Implemented** — public checkout reference GETs including `GET /delivery/availability` (calculator + `ProductLeadTimeResolver` + HTTP). **Not Verified** for product-specific `min_date` until the real-product E2E passes on `mouna_test` (Q22).

## 18. Progress

- 1 December 2026: the delivery zones, shipping countries, availability, and payment methods GETs were marked public for the global authentication guard. Full DB-required E2E with Redis and `mouna_test` passed 55 tests, with one opt-in auth throttling test skipped. The Q22 product lead-time limitation remains.
- Stage 5: `GET /delivery-zones`, `GET /shipping-countries`, `GET /payment-methods`.
- Stage 6: `TypeOrmModule.forFeature` for `DeliveryPeriod` and `DeliverySetting`.
- Pure modules: `delivery-availability.calculator`, `calendar`, `window`, types.
- HTTP: `DeliveryAvailabilityQueryDto`, `DeliveryAvailabilityService`, `DeliveryAvailabilityController`.
- E2E: `test/delivery-availability.e2e-spec.ts`.

## 19. Known limitations

No capacity per period. No admin screen; adding one needs a new ADR.

**Product-specific availability (Q22):**

- **Contract:** `product_ids` (validated, max 50) drives `min_date` via the longest `lead_time_days` among matching catalog rows.
- **Runtime:** `ProductLeadTimeResolver` loads `lead_time_days` by id (max over rows; null → 0). Not **Verified** until E2E confirms against a persisted product.
- **Undocumented policy:** whether `draft` / `hidden` products should be excluded from lead-time aggregation has no authoritative rule; resolver currently does not filter by `status`.
