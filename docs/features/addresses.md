# Addresses

## 1. Feature overview

Customers save up to **5 active delivery addresses** in active service zones, with one default address. Soft-deleted historical rows do not count toward the limit.

## 2. Scope

In: CRUD for own addresses and default selection. Out: order snapshots.

## 3. User roles

Customer. Admin does not edit customer addresses through these routes.

## 4. Permissions

Ownership. Another customer address id returns 404.

## 5. Business rules

City and zone must both be active, and the zone must belong to the selected city (`ZONE_CITY_MISMATCH` otherwise). A customer may have at most 5 active saved addresses (`deleted_at IS NULL`); historical soft-deleted rows do not count. Creating a sixth active address returns `409 ADDRESS_LIMIT_REACHED`. One default per user among active rows. Editing an address already used by an order or subscription inserts a new row and soft-deletes the old one atomically, so it does not increase the active count. The cap does not include free-text recipient addresses on event, gift, or shipping orders.

`city_id` is required on create and update (ADR-031). The legacy text column `city` is retained: the server sets it from the selected city's name for new or updated rows. Backfilled historical rows keep whatever text the customer typed until the next edit.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

List, create, get, update, delete. Delete sets `deleted_at`.

## 7. Related entities

Address, City, DeliveryZone, Order, Subscription.

## 8. Related endpoints

`GET/POST /me/addresses`, `GET/PUT/DELETE /me/addresses/{addressId}`.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

`city_id`, street, phone, and `delivery_zone_id` are required. Access details are optional. Free-text `city` is not accepted on input (`forbidNonWhitelisted`); the server derives stored `city` text from the city name. Unknown or inactive city → `422 CITY_NOT_FOUND`. Unknown or inactive zone → `422 ZONE_NOT_FOUND`. Zone of another city → `422 ZONE_CITY_MISMATCH`.

## 10. Security requirements

Queries filter by the current user and `deleted_at IS NULL`.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Partial unique index for the default address, from the ERD. Add a partial index on active addresses by `user_id` to support the count and list queries. Index on `city_id`. The create transaction locks the owning user row before counting active addresses and inserting, so concurrent creates cannot exceed the limit.

## 12. Background jobs

None.

## 13. Edge cases

Deleting the default promotes nothing automatically. The client sets a new default. A soft-deleted address is not listed and cannot be selected at checkout.

## 14. Failure scenarios

Unknown or inactive city returns 422 `CITY_NOT_FOUND`. Unknown or inactive zone returns 422 `ZONE_NOT_FOUND`. Zone/city mismatch returns 422 `ZONE_CITY_MISMATCH`. Creating a sixth active saved address returns 409 `ADDRESS_LIMIT_REACHED`.

## 15. Acceptance criteria

Historical orders still point at the old address row after an edit. Responses include `city_id` plus the legacy `city` text and `delivery_zone_id`.

## 16. Testing requirements

Integration: (1) update of a referenced address keeps the old row and creates a new one without changing the active count; (2) two defaults cannot exist; (3) the sixth active saved address returns 409 and is not inserted; (4) soft-deleted historical rows do not count; (5) simultaneous create requests cannot result in more than five active addresses; (6) matching city+zone succeeds and derives city text; (7) cross-city zone returns `ZONE_CITY_MISMATCH`; (8) missing/inactive city returns the documented codes; (9) backfilled rows remain readable and editable.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

Implemented (cascading locations Phase 7 / ADR-031).

## 18. Progress

Database layer (Step 1): permission and `SystemSetting` seed migrations, corrective migration clearing unapproved launch numerics to `NULL`, `addresses` migration with partial indexes, `Address` entity, and Identity module registration. Address HTTP and transactional service logic are implemented at `GET/POST /me/addresses` and `GET/PUT/DELETE /me/addresses/{addressId}`. Create/update use the owning user row lock, the 5-address cap, active-zone validation, one-active-default handling, and direct order/subscription reference replacement. Account and customer controller prefixes are corrected to `/me` and `/admin/customers`. Vitest unit coverage is present, and database integration coverage exercises the limit, soft-deleted rows, concurrency, and defaults when `_test` PostgreSQL is configured.

Cascading locations Phase 4: migration `1796002000018-AddAddressCityId` adds mandatory `addresses.city_id` with backfill from the linked delivery zone (including soft-deleted rows), clear failure when unmatched, and index. Create/update require `city_id`; the server derives `city` text from the city name; responses include `city_id`.

Phase 7 (2026-12-06): docs/contract hardening only; frontend handoff published; no address behavior change.

## 19. Known limitations

No map coordinates. No address verification provider.
