# Implementation progress

<<<<<<< HEAD
## 2026-12-06 — Cascading locations: Phase 7 hardening, docs, frontend handoff

- Authority: [ADR-031](../architecture/adr/ADR-031-cascading-locations.md); Phase 7 brief (no behavior change).
- Scope: migration chain safety on `mouna_test` (up → down 0020/0019/0018/0017 → up); Swagger contract bump to **3.6.0**; docs consistency for cascading locations; frontend handoff `docs/frontend/cascading-locations-handoff.md`; full unit + e2e verification. No application behavior changes.
- Contract/schema: `docs/api/swagger.yaml` **3.6.0** (planned breaking bump for address `city_id` and shipping `shipping_city_id`); `api:lint` valid (54 existing-style warnings); `db:test:migration:check` — no drift.
- Shared docs: `API_ENDPOINTS.md`, `README.md`, `AGENTS.md`, chatbot addresses, ADR-021 note, `REQUIREMENTS_TRACEABILITY.md`, `USER_ROLES_AND_PERMISSIONS.md`, delivery-settings contract version, this entry + status 7/7.
- Verification: migration chain on `mouna_test` — up to latest → revert 0020→0019→0018→0017 → up again — all succeeded; `db:test:migration:check` — no drift. `api:lint` — valid, 54 existing-style warnings. Full `npm test` after reset+migrate+`db:test:seed:reference`+`db:test:seed:categories`: **780 passed**, **2 failed** (`arabic-development-seed` CLI timeout under load), **1 skipped**; alone after clean reset **4/4**. Full `npm run test:e2e` after fresh reset+migrate+seeds: **143 passed**, **3 failed** under parallel load (`app.e2e` catalog admin; `subscription-reminders` BullMQ ×2), **1 skipped** (auth throttle opt-in); alone after clean reset: `app.e2e` **5/5**, `subscription-reminders` **3/3**. `npm run lint` exit 0 (existing warnings). `npx prettier --check` exit 1 (332 pre-existing style issues; Phase 7 did not run `--write`). `npm run build` exit 0. No dedicated `typecheck` script; build covers compile.
- Remaining: none for cascading locations (7/7). Stop after this phase.

## 2026-12-06 — Cascading locations: Phase 6 shipping checkout city_id

- Authority: [ADR-031](../architecture/adr/ADR-031-cascading-locations.md); [shipping.md](../features/shipping.md); Phase 6 brief.
- Scope: migration `1796002000020-AddOrderShippingDetailShippingCityId` (nullable FK + index, **no backfill**); `OrderShippingDetail.shipping_city_id`; checkout `ShippingDetailInput` requires `shipping_city_id` and rejects free-text `recipient_city` (`forbidNonWhitelisted` → `422 VALIDATION_ERROR`); server derives stored `recipient_city` from the active city name; validates active city (`SHIPPING_CITY_NOT_FOUND`) and city∈country (`CITY_COUNTRY_MISMATCH`); keeps `COUNTRY_NOT_SUPPORTED` and fee snapshot unchanged. Additive `shipping_city_id` (null for legacy) on order shipping responses. Gift shipping shares the same `shipping` object (local gift recipient fields still rejected). No local delivery, events, subscriptions, or fee changes.
- Contract/schema: additive Swagger request/response (no version bump); migration 0020; `api:lint` valid (54 existing-style warnings); `db:test:migration:check` — no drift.
- Shared docs: `shipping.md`, `ERROR_HANDLING.md`, `DATABASE_DESIGN.md`, `MONAT_ERD.md`, `DATABASE_MIGRATIONS.md`, chatbot knowledge (destination city), this entry; Shipping / Delivery reference → In Progress.
- Verification: focused checkout/DTO/migration — 33/33. Reset helper + migrate + reference seed. Full `npm test` after clean `mouna_test` reset: **781 passed**, **1 failed** under parallel load (`arabic-development-seed` CLI timeout — **4/4 alone** after clean reset), **1 skipped**. Phase 5 shipping-cities reverse test updated to down 0020 before 0019 (FK dependency). Full `npm run test:e2e` after clean reset: **142 passed**, **4 failed** under parallel pollution/BullMQ (`cooked_food` missing, extra reference rows, reminder job races — **catalog 12/12**, **public-products 4/4**, **checkout-reference 12/12**, **admin-orders 9/9** alone), **1 skipped** (auth throttle opt-in).
- Remaining: Phase 7 finish/verification.

## 2026-12-06 — Cascading locations: Phase 5 shipping cities

- Authority: [ADR-031](../architecture/adr/ADR-031-cascading-locations.md); [delivery-settings.md](../features/delivery-settings.md); Phase 5 brief.
- Scope: migration `1796002000019-CreateShippingCitiesTable` (no seed data in migration); `ShippingCity` entity + relation on `ShippingCountry`; idempotent reference seed for Lebanon 10 + Jordan 10 cities (lookup country by name; fees untouched); public `GET /shipping-countries/:id/cities` (active, `id ASC`, unpaginated; response `id`/`name`/`shipping_country_id`; inactive/unknown country → `404 SHIPPING_COUNTRY_NOT_FOUND`; invalid id → `422 VALIDATION_ERROR`). `GET /shipping-countries` unchanged. No checkout, orders, `order_shipping_details`, gifts, events, or subscriptions. Test DataSources that register `ShippingCountry` also register `ShippingCity` (TypeORM inverse relation).
- Contract/schema: additive Swagger path + `ShippingCity` schema (no version bump); migration 0019; `api:lint` valid (53 existing warnings); `db:test:migration:check` — no drift.
- Shared docs: `delivery-settings.md`, `ERROR_HANDLING.md`, `DATABASE_DESIGN.md`, `MONAT_ERD.md`, `DATABASE_MIGRATIONS.md`, ADR-022 allow-list, this entry.
- Verification: focused delivery/seed/migration — 59/59. Checkout reference e2e — 12/12. Reset helper `test/helpers/reset-mouna-test-db.mjs` refuses non-`*_test` (`Refusing to reset: require NODE_ENV=test and a *_test database name`). Full `npm test` after clean `mouna_test` reset: **776 passed**, **1 failed** under parallel load (`arabic-development-seed` CLI timeout — **4/4 alone** after clean reset), **1 skipped**. Full `npm run test:e2e` after clean reset: **146 passed**, **1 skipped** (auth throttle opt-in). Alone: checkout-reference + delivery-availability **22/22**.
- Remaining: phases 6–7 (remaining API, finish, verification).

## 2026-12-06 — Cascading locations: Phase 4 addresses city_id

- Authority: [ADR-031](../architecture/adr/ADR-031-cascading-locations.md); [addresses.md](../features/addresses.md); Phase 4 brief.
- Scope: migration `1796002000018-AddAddressCityId` (nullable → backfill including soft-deleted → fail if unmatched → NOT NULL + index); Address entity/DTO/service require `city_id`; derive `city` text from city name; validate active city + active zone belonging to city (`CITY_NOT_FOUND`, `ZONE_NOT_FOUND`, `ZONE_CITY_MISMATCH`); additive `city_id` on responses. Swagger updated for Phase 3 cities/zones and Phase 4 address fields (no version bump). No orders, checkout, gifts, events, subscriptions, or shipping cities.
- Contract/schema: `docs/api/swagger.yaml` additive (`/cities`, optional zone `city_id`, Address `city_id`); migration 0018; `api:lint` passed (existing warnings only).
- Shared docs: `addresses.md`, `ERROR_HANDLING.md`, `DATABASE_DESIGN.md`, `MONAT_ERD.md`, `DATABASE_MIGRATIONS.md`, this entry; Addresses status → In Progress pending verification.
- Verification: focused addresses unit/migration/identity — 24/24. Addresses e2e — 13/13. `api:lint` passed (existing warnings). `db:test:migration:check` — no drift. Full `npm test` on clean `mouna_test`: **769 passed**, **2 failed** under parallel load (`arabic-development-seed` CLI timeout — **4/4 alone**; `categories-seed` polluted by concurrent product FKs — **5/5 after clean reset**, fails alone once products reference seed rows), **1 skipped**. Full `npm run test:e2e`: **142 passed**, **1 skipped** (auth throttle opt-in `AUTH_E2E_THROTTLE=1`). Alone: delivery-availability **10/10**, checkout-reference **8/8**.
- Remaining: phases 5–7 (shipping cities, remaining API, finish, verification).

## 2026-12-06 — Cascading locations: Phase 3 cities and zones API

- Authority: [ADR-031](../architecture/adr/ADR-031-cascading-locations.md); [delivery-settings.md](../features/delivery-settings.md); Phase 3 brief.
- Scope: public `GET /cities` (active, `id ASC`); optional `city_id` on `GET /delivery-zones` (invalid → `422 VALIDATION_ERROR`; unknown/inactive city → `200 []`); additive `city_id` on zone responses. Cities added to ADR-022 unpaginated allow-list. No addresses, orders, checkout, shipping cities, or Swagger version bump.
- Contract/schema: Nest controllers/DTOs only in this phase. Swagger for Phase 3 paths deferred to Phase 4 (now applied additively).
- Shared docs: `delivery-settings.md`; ADR-022 allow-list; this progress entry.
- Verification: `npm test -- src/modules/delivery test/reference-seed-cities-zones.integration.spec.ts` — 56/56 passed. `npm run test:e2e -- test/checkout-reference-data.e2e-spec.ts` — 8/8 passed. Full `npm test` after clean `mouna_test` reset: 766 passed, 1 failed (arabic CLI guard timeout under load; 4/4 alone), 1 skipped. Full `npm run test:e2e`: 123 passed, 1 failed under parallel load on cities assertion (8/8 alone), 11 skipped (delivery-availability suite setup under load). Fixed `orders-checkout.integration.spec.ts` manual `DeliveryReferenceService` construction to inject `City` repo.
- Remaining: phases 4–7 (addresses, shipping cities, remaining API, finish, verification).

## 2026-12-06 — Cascading locations: Phase 2 local cities and zones (schema + seed)

- Authority: [ADR-031](../architecture/adr/ADR-031-cascading-locations.md); Phase 2 brief.
- Scope: forward migration `1796002000017-AddCitiesAndDeliveryZoneCityId`; `City` entity; `DeliveryZone.cityId`; reference seed for 7 Syrian cities and 21 zones (5 original names/fees preserved); test fixtures updated; seed idempotency/mapping tests. No addresses, orders, shipping cities, or public API/Swagger changes.
- Contract/schema: migration only (no Swagger).
- Shared docs: ADR-031 clarifications (optional `city_id` filter, unpaginated allow-list, Phase 5 shipping-cities seed); Q37–Q39; `DATABASE_DESIGN.md`; `MONAT_ERD.md`; `DATABASE_MIGRATIONS.md`.
- Verification: `npm run db:test:migration:run` applied `1796002000017`; `npm run db:test:migration:check` — no schema drift; `npm run db:test:seed:reference` succeeded; `npm test -- test/reference-seed-cities-zones.integration.spec.ts` — 3/3 passed. Full `npm test` with `mouna_test`: 92 files passed / 3 failed (pre-existing: missing `@anthropic-ai/sdk` in `node_modules`, Arabic development-seed timeout, categories-seed polluted rows). AppModule/e2e suites fail to import for the same missing Anthropic package; not introduced by this phase.
- Remaining: phases 3–7. Restore `@anthropic-ai/sdk` install before AppModule/e2e verification.

## 2026-12-06 — Cascading locations: Phase 1 documentation (ADR-031)

- Authority: user Phase 1 brief; [ADR-021](../architecture/ARCHITECTURE_DECISIONS.md) (extended); [ADR-031](../architecture/adr/ADR-031-cascading-locations.md).
- Scope: documentation only — accepted ADR-031 (cascading City → Zone and Shipping Country → Shipping City), annotated ADR-021 as Extended, resolved Q33–Q36. No application code, migration, seed, Swagger, or test changes.
- Contract/schema: none in this phase (planned across phases 2–7).
- Shared docs: ADR-031 file; `ARCHITECTURE_DECISIONS.md`; `OPEN_QUESTIONS.md`; this progress entry; short note in `IMPLEMENTATION_STATUS.md`.
- Verification: not run (docs-only phase; no code or tests).
- Remaining: phases 2–7 (schema/migration, seed, API contract, implementation, tests, verification). Confirm seed city/zone lists and whether `GET /delivery-zones` requires `city_id` before schema work.
=======
## 2026-12-06 — Organize HTTP DTOs by module

- Moved Catalog, Grandmas, Subscriptions, and Reviews HTTP DTOs to their owning `dto/` directories and updated imports. Controllers retain their routes, permission metadata, validation behavior, and response mapping. Shared Grandma route parameters now use one existing DTO definition.
- Contract and database schema are unchanged. Implementation review compared the original controller and DTO declarations with the relocated declarations.
- Luna verification: `npm.cmd run build` and `npm.cmd run lint` passed. `npm.cmd test -- src/modules/catalog/admin-categories.controller.spec.ts src/modules/catalog/admin-seasons.controller.spec.ts src/modules/grandmas/grandma-detail.controller.spec.ts test/reviews.dto.spec.ts` passed 13 tests in 4 files. `git diff --check` passed. Database-backed E2E tests were not run because the test database configuration was unavailable.
- Broader Luna verification: `npm.cmd test -- src/modules/catalog src/modules/grandmas src/modules/reviews src/modules/subscriptions test/reviews.dto.spec.ts` exited 0 with 19 test files and 73 tests passed.
- Full verification setup used local PostgreSQL and Redis and the disposable `mouna_dto_verify_20261206_test` database. `npm.cmd run db:test:migration:run` applied 28 migrations. `npm.cmd run db:test:migration:show` listed 28 applied migrations. `npm.cmd run db:test:migration:check` passed with `No changes in database schema were found`.
- `npm.cmd test -- --no-file-parallelism --maxWorkers=1 --testTimeout=20000` passed all 760 tests in 94 files on the clean test database. An earlier parallel run exceeded the default five-second timeout in two tests. A repeat on the reused test database found a category fixture modified by a previous run. The clean sequential run resolved both issues without changes to the code or assertions.
- `npm.cmd run test:migrations -- --testTimeout=20000` passed all 14 tests. Build and lint passed. `npm.cmd run api:lint` passed with 53 existing warnings. The local runtime was Node 22.14.0. CI uses Node 24.
- `npm.cmd run test:e2e -- --no-file-parallelism --maxWorkers=1 --testTimeout=20000` passed all 131 tests in 19 files on the separate `mouna_dto_http_20261206_test` database with local Redis. Setup applied the migrations and both reference and category seeds, matching the CI E2E job. An earlier run sharing the unit/integration database saw two leftover test delivery periods. The separate database resolved the failure.
- After E2E, migration status still showed 28 applied migrations and the drift check found no schema changes on the HTTP test database.
>>>>>>> origin/develop

## 2026-12-05 — CI: GitHub Actions jobs and notification socket test stability

- Authority: [ADR-026: GitHub Actions CI](../architecture/adr/ADR-026-github-actions-ci.md); [CI/CD](../engineering/CI_CD.md); `.github/workflows/ci.yml`.
- Scope: documented and implemented the Build and Test, E2E, and Security jobs. Build and Test uses Node 24 and PostgreSQL 18 for lint, `api:lint`, build, migration application/status/drift gates, and `npm test`. E2E uses Node 24, PostgreSQL 18, and Redis 7, applies migrations, seeds test data, and runs `npm run test:e2e`. Security runs `npm audit --audit-level=high --omit=dev`; Dependabot is configured weekly for npm and GitHub Actions. The `undici` override is `^7`. The notification socket E2E waits for a committed insert event safely and keeps REST unread-total polling as the authoritative check. No CD, Docker, coverage threshold, or SHA-pinning behavior was added.
- Contract/schema: none; no migration or API contract changed.
- Shared docs: ADR-026, CI/CD, and Open Questions Q4 closure; this progress entry.
- Verification: `npm run lint` passed; `npm run build` passed. `npm audit --audit-level=high --omit=dev` reported 1 high-severity `undici` finding and was not changed with `npm audit fix`. E2E was not run locally without Redis.
- Remaining: branch protection requires an external repository administrator to configure Build and Test, E2E, and Security as required checks; this repository change does not verify branch protection.

## 2026-12-05 — Concise chatbot replies

- The system prompt asks for one or two short sentences, with brief steps when a procedure requires them. It omits greetings, headings, recaps, and offers of further help.
- Verification: `npm.cmd run test -- test/chatbot.spec.ts` passed 12 tests, with 1 skipped. The suite uses a fake provider. Live verification of response length remains pending.

## 2026-12-05 — Public chatbot

- Authority: the public chatbot request and [chatbot feature](../features/chatbot.md).
- Scope: anonymous `/chat`, HMAC IP buckets, Redis IP/global limits and socket leases with in-memory fallback, and IP-owned conversation history.
- Verification: focused chatbot tests passed 12/12 with a fake provider and local Redis. Targeted lint and TypeScript checks passed. The full suite reported 515 passed, 1 failed, 142 skipped and 12 failed suites, with existing merge conflicts and database setup failures. Build was blocked by merge conflicts in payment and subscription files.
- Remaining: resolve the existing conflicts and rerun full verification before the live provider smoke test. No real provider requests were sent.


## 2026-12-05 — Subscriptions: stringify admin cancellation and delivery response Id fields

- Authority: `docs/api/swagger.yaml` `Id` / `SubscriptionCancellationRequest` / `SubscriptionDelivery`; Remaining Admin APIs response-ID audit; `docs/features/subscriptions.md` §8.
- Scope: null-safe string serialization for admin cancellation-request `id`/`subscription_id`/`reviewed_by` and admin delivery `id`/`subscription_id` in local `response()` mappers. No Swagger, entity, migration, request DTO, CustomerSubscriptionsService, Dashboard, Reports, Super Admin, or shared mapper changes.
- Contract/schema: none (runtime alignment to existing Swagger `Id` strings).
- Shared docs: this progress entry; feature progress note.
- Verification: no dedicated unit specs for these two services; `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'; npm.cmd run test:e2e -- test/subscription-creation.e2e-spec.ts` — 19/19 passed; `npm.cmd run build` — exited 0; `npm.cmd run lint` — exited 0 (existing warnings only); `git diff --check` — clean.
- Remaining: real payment provider; Subscriptions stays In Progress.

## 2026-12-05 — Subscriptions: stringify customer subscription response Id fields

- Authority: `docs/api/swagger.yaml` `Id` / `Subscription` / `SubscriptionDelivery` / `SubscriptionCancellationRequest`; `docs/features/subscriptions.md` §8.
- Scope: null-safe string serialization for subscription `id`/`customer_id`, delivery ids, and cancellation-request ids (including nullable `reviewed_by`) in `CustomerSubscriptionsService` `view`/`create`/`detailView`/`requestCancellation`. Shared admin list/detail paths inherit the same mapping. No Swagger, entity, migration, request DTO, or Catalog/Address/PaymentMethod/PaymentTransaction/Refund mapper changes.
- Contract/schema: none (runtime alignment to existing Swagger `Id` strings).
- Shared docs: this progress entry; feature progress note.
- Verification: `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'; npm.cmd run test:e2e -- test/subscription-creation.e2e-spec.ts` — 19/19 passed; `npm.cmd run build` — exited 0; `npm.cmd run lint` — exited 0 (existing warnings only); `git diff --check` — clean. No dedicated `customer-subscriptions.service` unit file; plan unit suite unchanged.
- Remaining: real payment provider; Subscriptions stays In Progress.

## 2026-12-05 — Payments: stringify response Id fields

- Authority: `docs/api/swagger.yaml` `Id` / `PaymentTransaction` / `Refund`; payments feature §8.
- Scope: null-safe string serialization for PaymentTransaction and Refund Id fields in `PaymentStatusService` and admin subscription refund responses. No Swagger, entity, migration, request DTO, or Order/PaymentMethod mapper changes.
- Contract/schema: none (runtime alignment to existing Swagger `Id` strings).
- Verification: `npx vitest run test/payments-database.integration.spec.ts src/modules/payments` — 36/36 passed; `npm run test:e2e -- test/subscription-creation.e2e-spec.ts` — 19/19 passed; `npm run build` — exited 0; `npm run lint` — exited 0 (existing warnings only); `git diff --check` — clean.
- Remaining: live gateway vendor and reconciliation still open; Payments stays In Progress.

## 2026-12-05 — Random WhatsApp OTP codes

- Updated registration, password reset, and phone-change flows so `SMS_PROVIDER=mock` uses configured `OTP_DEMO_CODE` (or a random 6-digit code when unconfigured). Non-mock providers generate a random 6-digit code. A `mock` fallback after UltraMsg delivery now updates the challenge hash to `OTP_DEMO_CODE` when configured.
- Verification: `npm.cmd run build` exited 0; unit tests passed 65/65 across 13 files; auth and account E2E passed 28 tests with 1 skipped. SMS fallback/switching implementation was not modified.

## 2026-12-04 — Refresh rotation grace and per-chain reuse protection

- Added a 60-second refresh rotation grace window for network/concurrency retries. Grace reuse follows `replaced_by_id` to the latest active token; explicit logout rejects immediately, and reuse outside grace revokes only the affected token chain.
- Final verification passed: `npm.cmd run build` exited 0; `npm.cmd test -- src/modules/identity/auth --maxWorkers=1` passed 47 tests across 11 files; auth E2E passed 21 tests with 1 skipped.

## 2026-12-04 — Order timeline index

- Migration `1796002000015-IndexOrderStatusHistoryTimeline` builds a concurrent B-tree on `order_status_histories (order_id, changed_at, id)`. Both order detail paths filter by `order_id` and sort by `changed_at, id`.
- Benchmark on PostgreSQL 18.6 used a session-local table with 600,000 synthetic history rows across 100,000 orders. Median of nine measured runs after three warmups was 58.248 ms before the index and 0.034 ms after it. The same timeline query returned six rows in both cases. The plan moved from a sequential scan to a bitmap index scan and sorted the six matching rows. The benchmark measures local query execution with synthetic data.
- The TypeORM CLI reverted and reapplied migration `1796002000015` on `mouna_notify_verify_20261204_test`. PostgreSQL marked the resulting index ready and valid. `npm.cmd run db:test:migration:check` found no schema changes. `vitest run test/admin-order-status.integration.spec.ts` passed 21/21. `npm.cmd run build` exited 0.

## 2026-12-04 — Realtime authorization recheck

- Order status delivery rechecks active accounts, ownership, and `orders.view` before emitting. It removes subscribers who have lost access. Matching users are checked together, and delivery preserves PostgreSQL event order per order. The frontend protocol uses the existing events and migrations.
- With `NODE_ENV=test`, `DB_DATABASE=mouna_notify_verify_20261204_test`, `MONAT_REQUIRE_DB=1`, and local Docker Redis, `vitest run --config ./vitest.config.e2e.ts test/orders.socket.e2e-spec.ts --reporter=verbose` passed 1 test, including an admin who lost permission while connected and customer recovery after reconnect.
- With the same setup, `vitest run --config ./vitest.config.e2e.ts test/notifications.socket.e2e-spec.ts --reporter=verbose` passed 1 test, `vitest run --config ./vitest.config.e2e.ts test/account/account.e2e-spec.ts --reporter=verbose` passed 5, and `vitest run --config ./vitest.config.e2e.ts test/subscription-reminders.e2e-spec.ts --reporter=verbose` passed 3. Notifications is Verified.
- After making Socket.IO room removal synchronous, `npm.cmd run build` exited 0 and `npm.cmd run lint` exited 0 with 75 existing warnings. The order gateway and shared realtime module reported no warnings.

## 2026-12-04 — Realtime order status

- Implemented authenticated `/orders` subscriptions with customer ownership or the same admin permission as HTTP order detail. The transport is shared with notifications. REST owns order mutations and supplies the current snapshot after reconnect.
- Migration `1796002000014` publishes committed order status history through PostgreSQL. The event carries order ID, status, payment status, and change timestamp. The protocol and deployment steps are in [REALTIME.md](../api/REALTIME.md).
- With `NODE_ENV=test`, `DB_DATABASE=mouna_notify_verify_20261204_test`, and local Redis, `node --import tsx ./node_modules/typeorm/cli.js migration:run -d src/database/data-source.ts` applied `PublishOrderStatusChanges1796002000014` successfully.
- `vitest run --config ./vitest.config.e2e.ts test/orders.socket.e2e-spec.ts --reporter=verbose` and `vitest run --config ./vitest.config.e2e.ts test/notifications.socket.e2e-spec.ts --reporter=verbose` each passed 1 test. `vitest run test/admin-order-status.integration.spec.ts --reporter=verbose` passed 21 tests. The tests covered authenticated room access, rollback silence, post-commit delivery, the shared notification namespace, payment-only updates through REST, and recovery of a missed transition through REST after reconnect.
- `npm.cmd run build` and `npm.cmd run lint` exited 0. Lint reported warnings. The Orders and scheduling feature retains its existing In Progress status.

## 2026-12-04 — Realtime account notifications

- Implemented `/notifications` on the existing HTTP server. The socket verifies an active account, joins its private room, and emits `notifications.changed` after committed inserts and read-state changes. PostgreSQL migration `1796002000013` covers writes from all notification producers, including workers.
- The frontend handshake, badge refresh, reconnection, and deployment requirements are documented in [REALTIME.md](../api/REALTIME.md). REST routes and schemas are unchanged.
- `npm.cmd run build` and `npm.cmd run lint` exited 0. Lint reported existing warnings and no errors.
- `npm.cmd run test:migrations` passed 14/14. `npm.cmd run db:test:migration:run` applied all 25 migrations, including `1796002000013`, on `mouna_notify_verify_20261204_test`.
- `npm.cmd run test:e2e -- test/notifications.socket.e2e-spec.ts` passed 1/1 on the isolated database. It exercised valid and rejected sessions, room isolation, rollback, committed delivery, and unread-count refresh after marking a notification read. `npm.cmd test -- test/admin-order-decision.integration.spec.ts` passed 27/27 there after the shared test database's seed-test trigger blocked its setup.
- `npm.cmd test -- src/modules/notifications/notifications.service.spec.ts src/modules/notifications/notifications.controller.spec.ts src/modules/identity/notification-writer.service.spec.ts` passed 13/13.
- Account and reminder E2E remain pending because Redis was unavailable. The feature is Implemented. Apply the migration in the deployment database and connect the authenticated frontend to receive live updates.
## 2026-12-04 — Section 10 roles and permissions audit fixes

- Authority: `docs/product/USER_ROLES_AND_PERMISSIONS.md`, authentication and customer-admin feature docs, and ADR-026.
- Scope: Orders, Addresses, Notifications and account mutation endpoints are customer-only; `GET /me` remains available to customer, admin and super_admin. `PermissionsGuard` now fails closed for unprotected `/admin/*` paths. Customer detail always includes active addresses for callers already authorized by `customers.view`. The two unused customer address/order permission keys were removed from the runtime catalogue and product docs. Super Admin permission assignment expands mutating keys with the matching `*.view` key.
- Contract/schema: No new endpoint or entity. This does require a forward cleanup migration to remove legacy `customers.view_addresses` and `customers.view_orders_subscriptions` permission rows and assignments if those rows already exist in a deployed/database-populated environment; do not edit applied migrations.
- Verification: Unit/Luna verification passed 6 affected Vitest files and 39 tests. The Account and Customers E2E suites were attempted with `npm run test:e2e -- test/account/account.e2e-spec.ts test/customers/customers.e2e-spec.ts`, but both suites timed out in setup because Redis was unavailable at `127.0.0.1:6379`; 11 tests were skipped and no E2E pass is claimed.
- Remaining: start Redis/PostgreSQL `_test` services and rerun the two E2E specs before marking the related features Verified.
- Cleanup migration: `1796002000016-RemoveUnusedCustomerPermissions.ts` removes legacy `customers.view_addresses` and `customers.view_orders_subscriptions` assignments and rows in `up`, and idempotently restores only those keys in `down`.

## 2026-12-04 — Payments: reject electronic initiation for a cash order

- Authority: `docs/features/payments.md` §5 and §9; `docs/product/BUSINESS_LOGIC.md` Payments; ADR-013.
- Scope: `POST /payments` for an order now loads the stored payment method inside the initiation transaction and returns `409 CONFLICT` when that method is missing or not `electronic`. The request method must still be an active electronic method and may differ from the stored id. Subscription initiation is unchanged. No Swagger, DTO, entity, or migration edit.
- Contract/schema: none.
- Shared docs: `docs/features/payments.md` §9; `docs/planning/IMPLEMENTATION_STATUS.md` payments row remains In Progress.
- Verification: `node ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/subscription-creation.e2e-spec.ts -t "rejects an electronic payment for a pending unpaid cash order|initiates mock payments for owned subscriptions and orders"` with `NODE_ENV=test`, `DB_HOST=localhost`, `DB_DATABASE=mouna_test`, `MONAT_REQUIRE_DB=1`, `REDIS_URL=redis://127.0.0.1:6379` — passed. 2 passed, 17 skipped, 1 file. The cash-order case and the existing electronic-order payment case both passed. Earlier, with Redis down, the same command failed before either test ran. `node ./node_modules/vitest/vitest.mjs run test/payments-database.integration.spec.ts` — 10 passed after applying the already pending migration `AddPaymentSessionUrl1796002000012` to local `mouna_test`. That file stubs `OrderPaymentService` and does not cover the cash-order branch.
- Remaining: A `PaymentTransaction` created before this guard can still be confirmed by the webhook. Payments stays In Progress because a live gateway is still pending.

## Mock checkout on deployed environments

- Allow explicit `PAYMENT_PROVIDER=mock` in staging and production with a private `MOCK_PAYMENT_SECRET` of at least 32 characters. The default remains `unconfigured`.
- Successful mock initiation returns HTTP 200 and the same response body after applying the signed simulated success. Hosted checkout creation still returns HTTP 201. No schema change is required.
- `npm.cmd test -- --run src/modules/payments/mock-payment-gateway.spec.ts src/modules/payments/payment-flow.controller.spec.ts src/app.environment.spec.ts` passed 14/14. `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd run api:lint` (53 existing warnings), and `git diff --check` passed. The subscription E2E assertions were updated for mock HTTP 200. That suite still needs local Redis on port 6379.

## Hosted checkout and pending payment resume

- Defined `payment_url` and `gateway_action.payment_url` for hosted checkout. The adapter receives the server-configured `PAYMENT_RETURN_URL` with `payment_id`. The return page reads the transaction status from the existing customer-owned GET endpoint, while the verified webhook controls payment state.
- Added migration `1796002000012` for the pending session URL. Repeating the same eligible request returns HTTP 200 with the existing transaction and URL. Initial requests still return HTTP 201. Verified failure allows a new attempt. Uncertain pending attempts and legacy rows without a URL require gateway reconciliation. Live gateway selection and the storefront return route remain deployment inputs.
- Luna verification passed `npm.cmd run build` and `npm.cmd run api:lint` (53 warnings). `npm.cmd exec vitest run src/modules/payments/payment-gateway.spec.ts src/modules/payments/mock-payment-gateway.spec.ts` passed 9 tests. `npm.cmd exec vitest run test/payments-database.integration.spec.ts` passed 10 tests on an isolated local `_test` database. All 24 migrations applied and TypeORM reported no drift. The new integration case covers persistence, the server return URL, resuming without a new gateway session, verified failure and retry, and pending attempts without a URL. The Redis-backed subscription HTTP suite could not run because no local Redis instance was reachable.

## 2026-12-03 — Gifts: shipping gift checkout

- Authority: `docs/features/gifts.md` §9; `docs/features/shipping.md` §5; `docs/api/swagger.yaml` `GiftDetailInput`.
- Scope: Allow `is_gift` on `order_type = shipping` in `OrderCheckoutService`; reject local gift recipient fields on shipping; persist gift detail with null local recipient fields; event gift still `GIFT_NOT_ALLOWED`. No payment, migration, or Swagger edits.
- Contract/schema: none.
- Verification: `npx vitest run src/modules/orders/order-checkout.service.spec.ts` — 8 passed. After `npm run db:test:migration:run` applied `1796002000011` on `mouna_test`: `npx vitest run test/orders-checkout.integration.spec.ts` with `NODE_ENV=test` and `DB_DATABASE=mouna_test` — 6 passed (including shipping gift persistence).
- Remaining: none for checkout integration on migrated `mouna_test`.

## Production local media

- Allowed an explicit `STORAGE_PROVIDER=local` on a single production host with a public HTTPS delivery URL. Product images and Grandma recordings use the existing storage adapter and `/media/` handler. PostgreSQL continues to store the generated URLs. S3 remains available through the existing adapter.
- Updated the production handoff and deployment instructions. Live verification requires a persistent writable mount, proxy forwarding for `/media/`, and an upload followed by an HTTPS readback.
- Luna verification passed after correcting the Joi default syntax. `npm.cmd run build` exited 0 and `npm.cmd run api:lint` passed with 53 warnings.
- `npm.cmd test -- --run src/app.module.spec.ts src/common/storage/media-storage.spec.ts src/modules/catalog/admin-product-images-upload.controller.spec.ts src/modules/grandmas/admin-grandmas.controller.spec.ts src/modules/grandmas/grandmas.service.spec.ts src/modules/grandmas/grandma-detail.controller.spec.ts src/modules/grandmas/admin-voices.controller.spec.ts src/modules/grandmas/voice-page-url.spec.ts src/modules/grandmas/local-grandma-audio-storage.spec.ts` passed 25 tests across 9 files. The configuration regression test covers explicit production local HTTPS, invalid origins, S3 requirements, and the development default.
- Applied all 23 migrations on an isolated loopback PostgreSQL test database. With `NODE_ENV=test`, `DB_DATABASE=monat_local_media_20576_test`, and `MONAT_REQUIRE_DB=1`, `node --import dotenv/config ./node_modules/vitest/vitest.mjs run test/products.integration.spec.ts` passed 6 tests and `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/grandmas.e2e-spec.ts` passed 10 tests. The earlier product run on the shared test database failed during setup with `intentional seed test failure`. The isolated database was dropped after verification.

## OTP attempt persistence and error-code fix

- Unified wrong, expired and exhausted OTP failures as `INVALID_OTP` with HTTP 400 across registration, password reset and phone change.
- Moved wrong-code attempt increments outside success transactions using atomic `UPDATE ... RETURNING` statements; success transactions consume challenges atomically.
- Unit coverage passed 23 focused identity tests. Build passed. Lint passed with existing warnings.
- Auth E2E verification was attempted but not passed: the test environment did not capture the SMS code and 15 HTTP cases received 422 setup failures, so Authentication remains Implemented rather than Verified.

## Arabic development catalog seed

- Added a development-only Arabic sample seed for a Grandma, recipe, season, products, a box and a weekly subscription plan. It uses existing reference categories, runs in a transaction, and preserves existing rows. It is restricted to `mouna_dev` and never runs on application startup.
- `npm.cmd run build` passed. The Luna testing agent ran `npx.cmd vitest run test/arabic-development-seed.integration.spec.ts` against `mouna_test`: 4 tests passed, including idempotence, reference integrity, shipping eligibility, rollback and environment guards.
- Ran `npm.cmd run db:seed:arabic:dev` twice on `mouna_dev`. Readback confirmed one demo Grandma, season and recipe, four products including one box with two items, and one weekly subscription plan, without duplicates.

## Cooked-food shipping and plan image upload

- Implemented the user-approved permanent cooked-food shipping restriction using an internal category identity, a database check, category validation, and shipping catalog filtering. Forward migration 1796002000011 was applied to `mouna_test`. Existing databases with categories but no original cooked-food name require manual identity resolution before migration.
- Allowed either product editing or subscription-plan management permission on the existing image upload route. Runtime Swagger metadata and the maintained contract now reflect both keys.
- Final verification by the Luna testing agent: `npx.cmd vitest run --no-file-parallelism` passed 85 files and 647 tests; `npx.cmd vitest run --config ./vitest.config.e2e.ts --no-file-parallelism` passed 14 files and 105 tests, with one optional auth throttling test skipped. Isolated migration ambiguity and up/down tests passed; the test schema drift check found no changes. The persisted-product delivery-availability HTTP test passed, closing Q22. Build and lint passed, lint with warnings. No development database migration was run.
- Contract reconciliation: Swagger 3.4.0 and the permission mapping now document the existing OR permission on image upload. `npm.cmd run api:lint` passed with 53 warnings; `npx.cmd vitest run src/common/guards/guards.spec.ts` passed 13 tests; `npx.cmd vitest run --config vitest.config.e2e.ts test/subscription-plans.e2e-spec.ts` passed 2 tests after starting Redis. The first HTTP attempt failed during setup because Redis was unavailable.
- The owner approved a 10% commission and application of the pending migrations to `mouna_dev`. A pre-change check found no categories or reviews and the deadline already at 30 minutes. A custom PostgreSQL backup was created and verified, migrations 0010 and 0011 were applied, the three category reference rows were seeded, and the settings singleton was updated to 10% commission. Readback confirmed all values and both migration records. Local file storage was configured for development. Production S3 values and other environments remain unconfigured.
- Local storage verification: `npx.cmd vitest run src/common/storage/media-storage.spec.ts` passed 3 tests. `npm.cmd run api:lint` validated Swagger with 53 existing warnings.

## Reviews — verified status

- Reviewed the required cases against the executed review unit, PostgreSQL and HTTP tests, including delivery-to-review, subset submissions, duplicate concurrency, ownership, deadlines and product-only aggregates. G8 and G9 are complete.
- Marked Reviews Verified based on the recorded sequential `npm.cmd test -- --no-file-parallelism` (638 passed) and `npm.cmd run test:e2e -- --no-file-parallelism` (98 passed, one optional test skipped) runs. No new tests were run for this documentation change.

## Reviews and admin delivery merge verification

- Merged the latest admin Orders fulfillment and refund changes with customer review submission and order-detail projection. A real HTTP scenario advanced an order through delivery, verified one delivery history row, and submitted a customer review.
- Final sequential verification on `mouna_test`: `npm.cmd test -- --no-file-parallelism` passed 84 files and 638 tests; `npm.cmd run test:e2e -- --no-file-parallelism` passed 13 files and 98 tests, with one optional auth throttling test skipped. Build passed. An earlier E2E run exposed missing cleanup of the test admin activity log; the test was fixed and rerun successfully.

## Reviews and Orders integration

- Registered the guarded review submission route, bound an Orders-owned eligibility reader with a transaction-scoped order lock, and projected item reviews, deadlines and eligibility into customer order details.
- Final verification by the Luna testing agent against `mouna_test`: `node ./node_modules/vitest/vitest.mjs run --no-file-parallelism` passed 73 files and 354 tests; `node ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts --no-file-parallelism` passed 11 files and 83 tests, with one optional auth throttling test skipped. Real HTTP coverage includes review ownership, role checks, deadlines, duplicate submissions, order details and product averages. PostgreSQL tests cover concurrency and aggregate rollback isolation. Build and lint passed with lint warnings. An earlier parallel E2E run had three shared-fixture and BullMQ timing failures; the sequential run passed. The production admin delivery transition and its delivery-history writer remain pending in Orders.
## 2026-12-02 — Orders: admin order refunds (Stage 7)

- Authority: user-approved Stage 7 rules; `docs/features/orders.md § Business rules`; `docs/api/swagger.yaml § POST /admin/orders/{orderId}/refunds, RefundInput, Refund`; `docs/architecture/STATE_MACHINES.md § Payment status`; `docs/product/BUSINESS_LOGIC.md § Cancellation and refunds`; existing `SubscriptionRefundService` cents pattern and `refund.create` activity.
- Scope: `POST /api/v1/admin/orders/{orderId}/refunds` requires `orders.manage_payment_shipping` and `RefundInput`. It records a manual refund already handled outside the system. Electronic eligibility is the sum of `succeeded` `PaymentTransaction` amounts; cash eligibility is `order.total_amount` when `payment_status` is `paid` or `refunded`. Amounts are compared in integer cents. Partial refunds leave `payment_status` unchanged; it becomes `refunded` only when cumulative refunds equal the eligible amount. A cash order with succeeded electronic transactions returns 409. A succeeded capture may be refunded while `payment_status` is still `unpaid`. Fulfillment status is unchanged and no notification is sent. Success is HTTP 201 with string IDs, activity `refund.create`, in one pessimistic order-lock transaction. `OrdersModule` imports `OrderRefundModule` and does not import `PaymentsModule`. No migration, entity, gateway, or new permission was added.
- Contract/schema: Swagger `info.version` 3.3.2 → 3.3.4. Endpoint description and C-04 open-question text updated only. Paths, schemas, and permissions unchanged.
- Shared docs: `docs/features/orders.md`, `docs/architecture/STATE_MACHINES.md`, `docs/product/BUSINESS_LOGIC.md`, `docs/planning/OPEN_QUESTIONS.md` (C-04 resolved), `docs/planning/IMPLEMENTATION_STATUS.md`.
- Verification: `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/payments/order-refund.service.spec.ts src/modules/orders/admin-orders.controller.spec.ts src/modules/orders/admin-orders.service.spec.ts` — **3 files, 168 passed**. `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/payments/order-refund.service.spec.ts src/modules/payments/mock-payment-gateway.spec.ts src/modules/payments/payment-gateway.spec.ts src/modules/payments/payment-methods.service.spec.ts src/modules/orders/orders-cancel.service.spec.ts` — **5 files, 33 passed**. With `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'` and `--env-file=.env.test`: `test/admin-order-refund.integration.spec.ts` — **17/17 passed**; `test/admin-order-cancel.integration.spec.ts` — **12/12 passed** (isolated retry); `test/admin-order-decision.integration.spec.ts test/admin-order-status.integration.spec.ts test/admin-order-shipment.integration.spec.ts test/admin-order-update.integration.spec.ts test/admin-orders.integration.spec.ts` — **5 files, 74 passed**. `npm run build` exited 0. `npm run lint` exited 0 with existing warnings. `npm run api:lint` validated with 49 existing warnings. Feature remains In Progress, not Verified.
- Remaining: Socket.IO `order.status.updated` is still not implemented. Redis-backed admin-orders E2E was not run.

## 2026-12-02 — Orders: admin cancel

- Authority: user-approved Stage 6 rules; `docs/features/orders.md § Business rules`; `docs/api/swagger.yaml § POST /admin/orders/{orderId}/cancel, RequiredReasonRequest`; `docs/architecture/STATE_MACHINES.md § Order status`; `docs/product/BUSINESS_LOGIC.md § Cancellation and refunds, Inventory, Notifications`.
- Scope: `POST /api/v1/admin/orders/{orderId}/cancel` requires `orders.cancel` and `RequiredReasonRequest`. It cancels only `pending` or `confirmed` orders whose `payment_status` is not `refunded`. Success sets `status = cancelled`, stores `cancel_reason`, leaves `payment_status` unchanged, restores stock through `ProductsService.restoreStockForOrder` only when `inventory_held` is true, then clears that flag, and writes one history row (`note` null), one `order_status_changed` notification (`تم إلغاء طلبك من قبل الإدارة. سبب الإلغاء: {reason}`), and activity `order.cancel`, in one pessimistic-lock transaction. Invalid states return `409 INVALID_STATE_TRANSITION` with `لا يمكن إلغاء الطلب في هذه الحالة`. A paid `confirmed` order stays `paid`. No `Refund` row is created and `OrderPaymentService` is not called. Admin reject, fulfillment, shipment, customer cancel, payment webhook, and schema were not changed. Stage 7 refunds were not implemented.
- Contract/schema: none. Swagger was not edited. No entity, migration, or seed was edited. `docs/IMPLEMENTATION_STATUS.md` does not exist; the status table is `docs/planning/IMPLEMENTATION_STATUS.md`.
- Shared docs: `docs/features/orders.md`, `docs/planning/IMPLEMENTATION_STATUS.md`.
- Verification: `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/orders/admin-orders.controller.spec.ts src/modules/orders/admin-orders.service.spec.ts src/common/guards/guards.spec.ts src/modules/identity/notification-writer.service.spec.ts src/modules/orders/orders-cancel.service.spec.ts` passed 5 files and 172 tests. With `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`, `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/admin-order-cancel.integration.spec.ts test/admin-order-decision.integration.spec.ts test/orders-checkout.integration.spec.ts` passed 3 files and 44 tests. Neither run reported skipped tests. `npm run build` exited 0. `npm run lint` exited 0 with existing warnings, including the unbound-method warnings on permission-metadata handler references. Feature remains In Progress, not Verified.
- Remaining: admin refunds. Socket.IO `order.status.updated` is still not implemented. `docs/product/BUSINESS_LOGIC.md` still says admins may cancel once an order is `confirmed` and later; this stage follows the approved rule and the Swagger allowed set, which are `pending` and `confirmed` only.

## 2026-12-02 — Orders: Stage 4 shipping-only tracking prerequisite

- Authority: `docs/architecture/STATE_MACHINES.md § Shipping`; user-approved Stage 4 correction; `docs/features/orders.md § Business rules`; `docs/api/swagger.yaml § POST /admin/orders/{orderId}/status`.
- Scope: `POST /api/v1/admin/orders/{orderId}/status` still advances one fulfillment step. `out_for_delivery` now requires a recorded `order_shipping_details.tracking_number` only when `order_type = shipping`. Regular and event orders complete `confirmed → preparing → ready → out_for_delivery → delivered` without a shipping-details row. Gift and scheduled remain flags, not `order_type` values; a gift or scheduled shipping order still needs tracking because `order_type` is `shipping`. Refunded-order and illegal-step behavior is unchanged. Stage 5 `PUT .../shipment` was not changed. No entity, migration, seed, or Swagger edit.
- Contract/schema: none.
- Shared docs: `docs/features/orders.md`, `docs/planning/IMPLEMENTATION_STATUS.md`.
- Verification: with `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`, `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/orders/admin-orders.controller.spec.ts src/modules/orders/admin-orders.service.spec.ts src/common/guards/guards.spec.ts` passed 3 files and 140 tests. `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/admin-order-status.integration.spec.ts test/admin-order-shipment.integration.spec.ts` passed 2 files and 31 tests. `npm run build` exited 0. `npm run lint` exited 0 with existing warnings, including the unbound-method warnings on permission-metadata handler references. Feature remains In Progress, not Verified.
- Remaining: admin cancel and refunds. Socket.IO status emission is still not implemented.

## 2026-12-02 — Orders: admin shipment write

- Authority: `docs/features/orders.md § Business rules`; `docs/features/shipping.md`; `docs/api/swagger.yaml § PUT /admin/orders/{orderId}/shipment, ShipmentInput`; `docs/database/DATABASE_DESIGN.md § OrderShippingDetail`.
- Scope: `PUT /api/v1/admin/orders/{orderId}/shipment` records `tracking_number` (required, length 1–100) and optional nullable `shipping_company_name` (max 100) on an existing `order_shipping_details` row for `order_type = shipping` only. Omitted company name preserves the stored value, `null` clears it, and a supplied string including `""` is stored unchanged. A missing order or missing details row is `404 NOT_FOUND` with no implicit row. A non-shipping order is `409 INVALID_STATE_TRANSITION`. Any existing status is allowed; status, recipient, and checkout fields are unchanged. Success writes activity `order.shipment.update` in one pessimistic order-lock transaction and returns the admin order detail. No notification. Stage 4 status logic was not changed. Admin cancel, refunds, customer mapping, payment webhook, and schema were not changed.
- Contract/schema: none. Swagger was not edited. No entity, migration, or seed was edited.
- Shared docs: `docs/features/orders.md`, `docs/features/shipping.md`, `docs/product/USER_ROLES_AND_PERMISSIONS.md`, `docs/planning/IMPLEMENTATION_STATUS.md`.
- Verification: with `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`, `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/orders/admin-orders.controller.spec.ts src/modules/orders/admin-orders.service.spec.ts src/common/guards/guards.spec.ts` passed 3 files and 138 tests. `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/admin-order-shipment.integration.spec.ts test/admin-order-status.integration.spec.ts` passed 2 files and 29 tests. `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/admin-order-decision.integration.spec.ts test/admin-order-update.integration.spec.ts test/admin-orders.integration.spec.ts` passed 3 files and 43 tests. `npm run build` exited 0. `npm run lint` exited 0 with existing warnings, including the unbound-method warnings on permission-metadata handler references. `node --env-file=.env ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/admin-orders.e2e-spec.ts` skipped 1 file and 9 tests. A direct connection to `127.0.0.1:6379` returned connection refused, and `.env` does not set `REDIS_URL`. Those skipped tests are not passed. Feature remains In Progress, not Verified.
- Remaining: admin cancel and refunds. Socket.IO `order.status.updated` is unresolved: `package.json` has no `socket.io`, `@nestjs/websockets`, or `@nestjs/platform-socket.io`, and `OrdersModule` has no gateway. Regular and event orders still have no shipping-detail row from this endpoint, so they cannot reach `out_for_delivery` until another approved path stores `tracking_number`.

## 2026-12-02 — Orders: admin fulfillment status

- Authority: `docs/features/orders.md § Business rules`; `docs/api/swagger.yaml § POST /admin/orders/{orderId}/status, OrderStatusUpdateRequest, ShipmentInput`; `docs/architecture/STATE_MACHINES.md § Order status`; `docs/database/DATABASE_DESIGN.md § OrderShippingDetail`; `docs/api/REALTIME.md`; ADR-016.
- Scope: `POST /api/v1/admin/orders/{orderId}/status` advances one fulfillment step (`confirmed → preparing → ready → out_for_delivery → delivered`) for regular, event, gift, and scheduled orders. A confirmed cash order may advance while `unpaid`. `payment_status = refunded` returns `409 INVALID_STATE_TRANSITION`. `out_for_delivery` requires `order_shipping_details.tracking_number` of length 1–100 and does not create a shipment. Success writes one history row (`status` is the new status; there is no previous-status column), one `order_status_changed` notification with the approved Arabic copy, and activity `order.status.update`, in one pessimistic-lock transaction. The admin note stays on the history row. Socket.IO is not emitted. The shipment write route, admin cancel, refunds, customer mapping, and payment webhook were not changed.
- Contract/schema: none. Swagger was not edited. No entity, migration, or seed was edited.
- Shared docs: `docs/features/orders.md`, `docs/planning/IMPLEMENTATION_STATUS.md`.
- Verification: with `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`, `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/orders/admin-orders.controller.spec.ts src/modules/orders/admin-orders.service.spec.ts src/modules/identity/notification-writer.service.spec.ts src/common/guards/guards.spec.ts` passed 4 files and 118 tests. `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/admin-order-status.integration.spec.ts` passed 1 file and 19 tests. `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/admin-order-decision.integration.spec.ts test/admin-order-update.integration.spec.ts test/admin-orders.integration.spec.ts` passed 3 files and 43 tests. `npm run build` exited 0. `npm run lint` exited 0 with existing warnings, including the unbound-method warnings on permission-metadata handler references. `node --env-file=.env ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/admin-orders.e2e-spec.ts` skipped 1 file and 9 tests. A direct connection to `127.0.0.1:6379` returned `ECONNREFUSED`, and `.env` does not set `REDIS_URL`. Those skipped tests are not passed. Feature remains In Progress, not Verified.
- Remaining: shipment write, admin cancel, and refunds. Socket.IO `order.status.updated` is unresolved: `package.json` has no `socket.io`, `@nestjs/websockets`, or `@nestjs/platform-socket.io`, and `OrdersModule` has no gateway. Regular and event orders have no shipping-detail row until one is recorded, so they cannot reach `out_for_delivery` through this endpoint until `tracking_number` is stored. The shipment write route is still not implemented.

## 2026-12-02 — Orders: admin approve and reject

- Authority: `docs/features/orders.md § Business rules`; `docs/api/swagger.yaml § POST /admin/orders/{orderId}/approve, POST /admin/orders/{orderId}/reject, RequiredReasonRequest`; `docs/architecture/STATE_MACHINES.md § Regular cash`; `docs/product/BUSINESS_LOGIC.md § Cancellation and refunds, Notifications`.
- Scope: `POST /api/v1/admin/orders/{orderId}/approve` confirms a pending unpaid regular `cash_on_delivery` order, leaves `payment_status = unpaid`, and writes one admin history row, one `order_status_changed` notification (`تم تأكيد طلبك، وسيتم البدء بتجهيزه قريباً.`), and activity `order.approve`. `POST /api/v1/admin/orders/{orderId}/reject` cancels a pending order, stores `cancel_reason`, restores stock through `ProductsService.restoreStockForOrder` only when `inventory_held` is true, then clears that flag, and writes one history row, one `order_rejected` notification, and activity `order.reject`. History `note` is null, matching customer cancellation and payment confirmation. Ineligible approval and non-pending rejection return `409 INVALID_STATE_TRANSITION`. Payment webhook confirmation, fulfillment, shipment, admin cancel, and refunds were not changed.
- Contract/schema: none. Swagger was not edited. No entity, migration, or seed was edited.
- Shared docs: `docs/features/orders.md`, `docs/planning/IMPLEMENTATION_STATUS.md`.
- Verification: with `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`, `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/orders/admin-orders.controller.spec.ts src/modules/orders/admin-orders.service.spec.ts src/common/guards/guards.spec.ts test/admin-order-decision.integration.spec.ts` passed 4 files and 119 tests. The same environment then ran `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/orders/orders-cancel.service.spec.ts src/modules/catalog/products.service.checkout.spec.ts test/orders-checkout.integration.spec.ts test/admin-order-update.integration.spec.ts test/admin-orders.integration.spec.ts` and passed 5 files and 49 tests. `npm run build` exited 0. `npm run lint` exited 0 with existing warnings, including the unbound-method warnings on permission-metadata handler references. `node --env-file=.env ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/admin-orders.e2e-spec.ts` skipped 1 file and 9 tests because Redis on `127.0.0.1:6379` refused connections and `.env` does not set `REDIS_URL`. Those skipped tests are not passed. Feature remains In Progress, not Verified.
- Remaining: admin status, shipment, cancel, and refunds. Socket.IO status emission is still not implemented. The separate electronic-payment documentation correction was not mixed into this change.

## 2026-12-02 — Orders: admin PATCH note and cash paid

- Authority: `docs/features/orders.md § Business rules`; `docs/api/swagger.yaml § PATCH /admin/orders/{orderId}, AdminOrderUpdate`; ADR-013; `docs/architecture/STATE_MACHINES.md § Regular cash, Payment status`.
- Scope: `PATCH /api/v1/admin/orders/{orderId}` updates `delivery_responsible_note` and/or marks an unpaid `cash_on_delivery` order paid. Pending becomes `confirmed` / `paid` with one admin history row and `NotificationWriter.orderConfirmed`. Confirmed stays `confirmed` with no history row and no status notification. Other statuses, non-cash methods, and orders that are not unpaid return `409 CONFLICT`. Activity actions are `order.delivery_note.update` and `order.payment.mark_paid`. Approve, reject, fulfillment, shipment, admin cancel, refunds, and webhook confirmation were not changed.
- Contract/schema: none. Swagger was not edited. No entity, migration, or seed was edited.
- Shared docs: `docs/features/orders.md`, `docs/planning/IMPLEMENTATION_STATUS.md`.
- Verification: with `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`, `node --env-file=.env ./node_modules/vitest/vitest.mjs run src/modules/orders/admin-orders.controller.spec.ts src/modules/orders/admin-orders.service.spec.ts src/common/guards/guards.spec.ts test/admin-order-update.integration.spec.ts test/admin-orders.integration.spec.ts` passed 5 files and 74 tests. `npm run build` exited 0. `npm run lint` exited 0 with existing warnings, including the unbound-method warnings already used by the permission-metadata spec. `mouna_test` was behind the committed schema (`subscription_delivery_id` was missing), so `npm run db:test:migration:run` applied existing migrations `1796002000009` and `1796002000010` there. `reviews` had 0 rows before that run. No migration file was edited. Feature remains In Progress, not Verified.
- Remaining: admin approve, reject, status, shipment, cancel, and refunds.

## 2026-12-02 — Reviews: independent verification complete

- Authority: `docs/features/reviews.md § Acceptance and required tests` and `docs/planning/plans/DEV2-ROADMAP.plan.md § F — Reviews and aggregates`.
- Luna verified real PostgreSQL service writes through a test-owned eligibility port. The overlapping-batch test confirmed one winner, a `409 REVIEW_ALREADY_EXISTS` loser, and no losing-only rows. The added cases also cover subset follow-up, product rating isolation, invisible uncommitted and rolled-back rows, batched item review lookup, and refusal to revert a populated review table.
- Set `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`. `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/reviews-database.integration.spec.ts test/convert-reviews-migration.integration.spec.ts test/reviews.service.spec.ts test/reviews.dto.spec.ts test/reviews.controller.spec.ts` passed 5 files and 26 tests. `node --env-file=.env ./node_modules/vitest/vitest.mjs run` passed 72 files and 351 tests.
- Full E2E first failed on missing test-only configuration and subscription reminder timing. With temporary Redis on `127.0.0.1:16379`, a synthetic test JWT secret, `SMS_PROVIDER=console`, and `PUBLIC_WEB_ORIGIN=http://localhost:3000`, `node --env-file=.env ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts --no-file-parallelism --maxWorkers=1` passed 11 files and 82 tests with one skip. The Redis container was stopped after verification.
- `npx.cmd oxlint --type-aware test/reviews-database.integration.spec.ts test/convert-reviews-migration.integration.spec.ts` and `git diff --check` passed.
- Remaining: G8 delivery-history and Orders integration gates the live Reviews POST and order detail. G9 tracks Catalog ratings after a live POST. Feature F remains In Progress.

## 2026-12-02 — Reviews: Luna verification

- Authority: `docs/features/reviews.md § Acceptance and required tests` and `docs/planning/plans/DEV2-ROADMAP.plan.md § F — Reviews and aggregates`.
- Luna added `test/reviews.service.spec.ts`, `test/reviews.dto.spec.ts`, and `test/reviews.controller.spec.ts`. The database spec retains migration discovery assertions and can skip safely when test database configuration is absent.
- The first `npm.cmd test` run without test database overrides failed at import in seven database suites because `.env` defaults to `mouna_dev`. The configured rerun passed. For the commands below, set `$env:NODE_ENV='test'; $env:DB_DATABASE='mouna_test'; $env:MONAT_REQUIRE_DB='1'`. Node loaded the remaining connection settings via `--env-file=.env`.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run` — 72 files, 347 tests passed. The focused service, DTO and controller checks accounted for 13 tests.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run test/reviews-database.integration.spec.ts test/convert-reviews-migration.integration.spec.ts` — 2 files, 9 tests passed.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/public-products.e2e-spec.ts` — 1 file, 4 tests passed.
- `node --env-file=.env --import tsx ./node_modules/typeorm/cli.js migration:show -d src/database/data-source.ts` confirmed `1796002000010` was latest. After confirming zero `reviews` rows, the same CLI invocation with `migration:revert` and then `migration:run` succeeded. `node --env-file=.env --import tsx ./node_modules/typeorm/cli.js migration:generate src/database/migrations/.drift-check -d src/database/data-source.ts --check` found no drift.
- `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd run api:lint`, and `git diff --check` passed. Lint and API lint reported warnings.
- Remaining: G8 still gates live review submission and order-detail verification, and G9 tracks Catalog updates after a live POST. Full E2E was deferred because Redis was unavailable. Reviews remains In Progress.

## 2026-12-02 — Reviews: submission service and controller prepared

- Authority: `docs/features/reviews.md § Feature and business rules, HTTP contract and customer flow`; ADR-029; `docs/api/swagger.yaml § POST /orders/{orderId}/reviews`; `docs/engineering/SECURITY.md § Authorization, Input and data`.
- Scope: transaction-aware eligibility boundary, deadline/duplicate rules, atomic review writes, response mapping, guarded controller and batched review reads. G8 gates route registration and Orders detail integration.
- Contract/schema: Swagger 3.3.2 adds approved 403/500 cases and missing-history detail behavior. Existing item-level migration `1796002000010` is unchanged.
- Verification: `npm.cmd run build` exited 0; `npm.cmd run lint` exited 0 with warnings outside Reviews; `npm.cmd run api:lint` exited 0 with 49 warnings. `git grep -n 'TODO(dev'` found one source marker, covered by tracker G8. Tests and migration execution are pending the testing agent.
- Remaining: Developer 3's owner-scoped eligibility adapter, production delivery history, and detail projection. The roadmap records the integration and live acceptance cases.

## Public catalog — ranking and item reviews

- The owner approved deleting development order-level reviews, counting delivered regular orders for popularity, and returning 404 for products in hidden categories. Prepared forward migration 1796002000010 and updated the review entity.
- Registered the public product routes and added owning-module reads for popularity and product ratings. `npm.cmd run build` passed. Feature F review submission and final tests remain pending.
- Applied migration 1796002000010 to `mouna_test`. Final verification identified an Orders/Payments module cycle in the merged application; extracted the payment-methods module to restore the dependency direction. Reverification is in progress.
- Final verification used a separate Luna agent and `mouna_test`: `npm.cmd test -- --run --no-file-parallelism` passed 69 files and 334 tests; `npm.cmd run test:e2e -- --run --no-file-parallelism` passed 11 files and 82 tests with one opt-in auth throttling test skipped. Isolated migration up/down and database checks passed; migration check reported no schema changes. Additional filter coverage identified and verified a fix for implicit boolean conversion of `is_box=false`. Build and lint passed, lint with existing warnings. Feature F review writes remain pending.

## Public catalog — public settings

- Added the public settings endpoint in Identity using the existing seeded singleton. It returns platform name and currency.
- Verification deferred until the final testing phase at the user's request. Product list and detail, popularity policy, product ratings and hidden-category detail decision remain pending.
- Prepared an internal Catalog service for active-product filtering, channel selection, pagination, basic sorting and detail lookup. It is not exposed through public product controllers yet. Rating, popularity, hidden-category detail policy and efficient response mapping remain to be completed.
- Batched public product images, boxes and items, and added a Grandma-owned read for active linked voices. The public product routes and final verification remain pending.
- Added Swagger response metadata for public settings and prepared public product query metadata and bounded integer IDs. Build passed; tests remain deferred.
- Prepared an unregistered public products controller with query and path validation. The service explicitly refuses unsupported popularity and rating sorts rather than returning an unrelated order. Product release gates and tests remain pending.
- Prepared public product response DTOs for the controller, including category, season, box, voice and pagination shapes. Build passed; controller registration and testing remain pending.

## 2026-12-01 — Subscription delivery reminders

- Implemented one in-app reminder per scheduled delivery of an active subscription, due at 09:00 Asia/Damascus the day before. A five-minute BullMQ sweep recovers missing jobs before delivery day. A nullable delivery foreign key and partial unique index deduplicate database inserts.
- Migration `1796002000009` was applied to `mouna_test` and `mouna_dev` (the latter after a verified backup); its down/up was tested on an isolated database. The worker retries retained failed or completed jobs when a delivery remains eligible and has no notification.
- Final verification: build and lint passed (lint warnings remain); sequential unit/integration passed 59 files and 266 tests; sequential PostgreSQL/Redis E2E passed 10 files and 77 tests, with one opt-in authentication throttling test skipped. Reminder coverage includes Damascus time boundaries, worker retries, sweep recovery and duplicate prevention.

## 2026-12-01 — Subscription management and mock payment integration

- Implemented customer subscription list, detail and cancellation requests; admin subscription list/detail, cancellation review and refund recording; and delivery list/status updates. Writes use parent subscription locks and transactional activity logging. Payment and refund history is read through Payments.
- Implemented payment initiation and signed webhook processing for orders and subscriptions. The development/test mock returns simulated success through the same verified webhook path; production and staging reject mock configuration. Subscription activation/delivery generation and order confirmation/history/notification occur in the payment transaction. A provider initiation failure after transaction creation leaves the pending payment for reconciliation rather than assuming it failed.
- Configured a locally generated private mock secret and `PAYMENT_PROVIDER=mock` in the ignored development `.env`. Verified reference data tables in `mouna_dev` were empty, then ran `npm run db:seed:reference` to populate the existing documented delivery and payment reference data. No existing reference rows were overwritten.
- Focused PostgreSQL/Redis HTTP tests passed 18/18. Full sequential E2E with Redis passed 9 files and 74 tests with one opt-in auth throttling test skipped. Full sequential unit/integration verification passed 59 files and 265 tests. Build and lint passed with existing warnings. Initial full E2E attempts had missing test environment variables; the rerun with the complete test configuration passed. The real provider, production S3 verification and delivery reminder integration remain pending.

## 2026-12-01 — Customer subscription reads and cancellation requests in progress

- Added customer `GET /subscriptions`, `GET /subscriptions/{subscriptionId}`, and `POST /subscriptions/{subscriptionId}/cancellation-requests`. Reads filter by customer and detail includes deliveries, cancellation requests, payment transactions and refunds. Cancellation requests lock the owned subscription, require active status, and reject a second pending request.
- Build passed. Focused HTTP tests are prepared but have not been run; the feature remains in progress. Payment initiation, verified webhook integration, and admin subscription operations remain pending.

## 2026-12-01 — Commission dashboard requirement

- The user specified that the platform owner sets the commission and Super Admin must be able to update it through the dashboard. Existing Swagger and the Super Admin feature document describe settings as read-only, with no settings write route. The update contract, permission and audit behavior remain to be agreed; no API or database change was made.

## 2026-12-01 — Development database migration and deadline

- With explicit user approval, backed up `mouna_dev` to a custom PostgreSQL archive in the local temporary directory and verified its archive listing. Applied the 12 existing pending migrations with `npm run db:migration:run`.
- Set `system_settings.payment_deadline_minutes` to 30 where the singleton value was NULL, then read it back as 30. `commission_rate` remains NULL. No migration source was edited.

## 2026-12-01 — Mock payment gateway preparation

- Added an explicitly selected mock gateway for development/test only, with a required private secret and HMAC callback verification. It produces simulated success. The default remains fail-closed without a provider; the mock cannot be enabled in staging or production.
- The mock is a provider adapter only. Payment creation and webhook HTTP handlers and their activation integration are not implemented yet. Focused gateway tests passed 9/9, covering signed simulated success, rejection of invalid signatures and payloads, environment and secret restrictions, and fail-closed default behavior. Build and lint passed with existing warnings. Replace this adapter when a real provider is chosen.
- Development deadline update: `mouna_dev` has no system settings row, its two numeric columns are still NOT NULL, and the settings seed and nullable-setting migrations have not been applied. The user's approved update to 30 minutes changed no rows; no migrations or other database changes were run.

## 2026-12-01 — Customer payment status

- Added `GET /payments/{paymentId}` with authenticated customer role and ownership filtering through the payment's order or subscription. Missing or foreign transactions return 404.
- The focused PostgreSQL HTTP test passed for owned order and subscription payments, foreign-customer isolation, authentication, invalid and missing IDs, and response projection. Build and lint passed with existing warnings. Payment creation and webhook handling remain pending, and no provider is configured.

## 2026-12-01 — Payment gateway preparation and development settings

- Added the provider-neutral `PaymentGateway` interface and a fail-closed unconfigured implementation. It rejects initiation with `PAYMENT_PROVIDER_UNAVAILABLE` and rejects webhook verification. No payment endpoint or real provider was added.
- The user approved setting the development deadline to 30 minutes. A guarded update in `mouna_dev` changed no rows because `system_settings` is empty. Inspection showed its numeric columns are still NOT NULL and the seed and nullable-setting migrations are pending, along with other migrations including the subscription tables. No migration or database row was changed. Do not populate the missing commission rate from an example.
- Payment initiation, verified webhooks, and provider integration remain pending. The gateway module tests passed 2/2; build and lint passed with existing warnings.
- Added an internal transactional paid-activation service that locks the subscription, verifies a successful transaction, respects the deadline, and generates weekly or three-calendar-month delivery dates. The webhook caller must lock the subscription before recording payment in the same transaction. Focused PostgreSQL/Redis tests passed 10/10, covering weekly and seasonal dates, idempotency, rollback, deadline boundaries and lock races. The service is not connected to a webhook.
- Final verification with `NODE_ENV=test`, `DB_DATABASE=mouna_test`, `MONAT_REQUIRE_DB=1` and temporary Redis: `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --no-file-parallelism` passed 58 files and 258 tests. The same command with `--config ./vitest.config.e2e.ts` passed 9 files and 66 tests, with one opt-in auth throttling test skipped. Build and lint passed with existing warnings. An interrupted earlier E2E left a test-only audit trigger in `mouna_test`; it was removed before the successful rerun.

## 2026-12-01 — Subscription expiry service in progress

- Added a row-locking expiry service and a Payments-owned successful-payment reader. The method checks the deadline and status under the subscription lock and refuses to cancel when a successful payment is recorded.
- Added `POST /subscriptions`, the payment queue expiry processor and recovery sweep. The route checks customer ownership, active plan and delivery zone, optional electronic payment method and configured deadline. It calculates the plan subtotal and delivery fees with integer cents, persists the snapshots, and schedules expiration after commit. If scheduling fails, the sweep retries.
- Focused PostgreSQL/Redis E2E passed 2/2, including validation, ownership, pricing, missing settings, scheduler recovery, deadline boundary, successful-payment guard and concurrent expiry. The full unit/integration suite passed 57 files and 256 tests with `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --no-file-parallelism`; the full E2E suite passed 9 files and 58 tests with one opt-in auth throttling test skipped using the same options and `--config ./vitest.config.e2e.ts`. Both ran with `NODE_ENV=test`, `DB_DATABASE=mouna_test`, `MONAT_REQUIRE_DB=1` and temporary Redis. Build and lint passed with existing warnings. A prior parallel full-suite run hit a PostgreSQL cleanup deadlock in the orders database test; the sequential rerun passed.
- Subsequent focused E2E passed 4/4 after adding a real Redis worker test that cancels an expired subscription and a transaction race test simulating a successful payment that holds the subscription lock first. The payment webhook itself is not implemented. Test settings and temporary Redis were restored.
- BullMQ 6 rejects custom job IDs containing a colon, so expiry jobs use the deterministic `expire-subscription-<id>` format. Payment-webhook lock coordination and activation remain pending. The 30-minute decision has not been persisted in a development database; no database configuration was changed.
- The local `.env` database name was corrected from nonexistent `mouna_devmention` to `mouna_dev`, which the user had previously selected. A read-only check confirmed `system_settings.payment_deadline_minutes` is still `NULL` there. No database rows were changed. Test runs explicitly used `mouna_test`.

## 2026-12-01 — Subscription payment deadline selection

- The user delegated the payment deadline choice. Selected 30 minutes for pending subscription payment. This is a starting configuration for the payment flow and can be revisited once the gateway's actual payment behavior is known.
- This records a decision only. The database setting has not been changed or backfilled. The commission rate is a separate unresolved decision under Q23. Subscription checkout and expiry remain unimplemented.

## 2026-12-01 — Plan image upload integration check

- Tested the documented `POST /admin/uploads/images` with real authorization and local storage, then used the returned URL in plan create and update. An admin with both `products.create_edit` and `subscriptions.manage_plans` can complete the flow. An admin with only `subscriptions.manage_plans` receives 403 on upload. Invalid media is rejected and does not create a file.
- Focused `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/subscription-plans.e2e-spec.ts` passed 2/2 using `mouna_test`, `MONAT_REQUIRE_DB=1`, temporary local media and Redis. `npm run build` and `npm run lint` passed with existing lint warnings. Temporary media and Redis were cleaned up.
- Frontend integration and a plan-only admin upload interface remain pending. Production S3 delivery still requires deployment verification.

## 2026-12-01 — Shared Arabic validation and fallback errors

- Localized shared validation messages and default HTTP exception messages to Arabic while retaining field names, codes, status codes and response structure. Internal server errors return a generic message and omit supplied details. Existing explicitly Arabic messages remain intact.
- `npm run build` and `npm run lint` passed with existing lint warnings. Focused validation tests passed 5/5 and focused plan E2E passed 2/2.
- With `NODE_ENV=test`, `DB_DATABASE=mouna_test`, and `MONAT_REQUIRE_DB=1`, `node --import dotenv/config ./node_modules/vitest/vitest.mjs run` passed 57 files and 256 tests. A prior `npm test` without explicit test DB settings failed collection for eight DB files because the test database guard rejected the configuration; no non-test DB work was run.
- With the same test DB settings and temporary Redis, `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts` passed 8 files and 56 tests; one opt-in auth throttling test was skipped. Redis was stopped afterward.
- Plan image upload remains an integration item: the current upload route requires `products.create_edit` and the plan contract has no dedicated upload operation. Customer subscription flow remains outside Feature E.

## 2026-12-01 — Subscription Plans contract validation review

- Preserved JSON value types for plan name, price, duration and delivery count, and reject booleans and arrays for plan IDs while retaining numeric ID strings. Explicit null image URLs are rejected as required by the non-nullable input schema. Extremely large page numbers return an empty filtered page rather than a database overflow.
- `npm run build` and `npm run lint` passed; lint reported 33 warnings. The focused PostgreSQL plan HTTP suite passed 2/2. With test DB settings, `MONAT_REQUIRE_DB=1`, and temporary Redis, `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts` passed 8 files and 56 tests, with one opt-in auth throttling test skipped. Redis was stopped.
- Shared global validation and fallback exception responses still include English messages. Arabic-only error closure requires shared error-handling work. The plan upload interface, frontend integration, and future customer subscription flow remain pending.

## 2026-12-02 — Account profile, phone, password, and notification routes

- Authority: `docs/features/account.md`; `docs/features/notifications.md`; ADR-015/ADR-026 and Swagger `/me*` paths.
- Scope: Implemented profile GET/PATCH, admin assigned-permission profile fields, phone-change request/OTP verification, password change with refresh-token revocation, and existing notification list/mark-read routes. Responses exclude `password_hash`, and another user's notification returns 404.
- Contract/schema: No migration or entity/schema change.
- Verification: `npm run build` passed; focused unit run passed 17 tests across account and notifications; account E2E passed 5 tests on `mouna_test`.
- Remaining: Live SMS vendor delivery and full production E2E verification remain unresolved; account feature is Implemented but not Verified until dedicated production verification is available.

## 2026-12-01 — Notifications HTTP and test implementation
## 2026-12-01 — Referenced box update

- Product update now returns an Arabic 422 validation error when an admin tries to remove the box extension from a product referenced by a subscription plan. The existing plan foreign key already restricts that removal.
- PostgreSQL `test/products.integration.spec.ts` passed 6/6. Focused `test/subscription-plans.e2e-spec.ts` passed 2/2 with test database configuration and temporary Redis, covering referenced removal rejection, unreferenced removal, and rollback on audit failure. `npm run build` and `npm run lint` passed; lint retained existing warnings. Redis was stopped.

## 2026-12-01 — Unavailable Grandma and plan image decisions

- The user chose to keep unavailable Grandmas and their active plans visible. The frontend should show «الجدة غير متوفرة مؤقتاً» on Grandma and plan pages. `GET /grandmas/{grandmaId}` exposes the status; a plan response provides the Grandma ID.
- User clarification: new orders are blocked while the Grandma is unavailable, but unavailability alone does not block a new subscription to an active plan. Existing orders and subscriptions continue. These write flows and the frontend message are not implemented as part of Feature E.
- The desired plan image experience is admin file selection followed by system upload. Swagger currently has no plan upload operation; the upload contract and frontend integration remain pending. No new HTTP contract was added.
- Focused PostgreSQL HTTP test `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts test/subscription-plans.e2e-spec.ts` passed 2/2 with `NODE_ENV=test`, `DB_DATABASE=mouna_test`, test application configuration and temporary Redis. It checks that an unavailable Grandma and her active plan remain visible and that Grandma detail omits private fields. Redis was stopped afterward.

## 2026-12-01 — Referenced box Grandma change

- The user approved rejecting changes to a box's Grandma while a subscription plan references the box. The product update checks the reference through a Subscriptions-owned service inside its product lock and returns the existing 422 validation response with an Arabic message.
- PostgreSQL `test/products.integration.spec.ts` passed 6/6, including referenced and unreferenced box edits and a concurrent plan creation race. Full DB-required E2E with temporary Redis passed 8 files and 56 tests, with one opt-in auth throttling test skipped. `npm run build` and `npm run lint` passed with existing lint warnings.
- Plan visibility for unavailable Grandmas and approved image hosts remain open.

## 2026-12-01 — Subscription Plans concurrency and verification

- Plan writes now acquire a PostgreSQL share lock on the linked product while checking Box ownership, preventing a concurrent product edit from changing its Grandma during the plan transaction. A later product edit still requires a cross-module policy.
- Extended `test/subscription-plans.e2e-spec.ts` with real database checks for preserved subscription price snapshots, audit-failure rollback, filters, same-Grandma validation, and lock contention.
- Focused E2E passed 2/2. With `NODE_ENV=test`, `DB_DATABASE=mouna_test`, `MONAT_REQUIRE_DB=1`, application test settings, and temporary Redis, `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts` passed 8 files and 56 tests, with one opt-in auth throttling test skipped. `npm run build` and `npm run lint` passed with existing lint warnings. Redis was stopped.
- Deferred decisions: handling an existing plan when its Box changes Grandma, visibility when a Grandma becomes unavailable, and an approved remote image host policy. Feature E remains unverified until applicable decisions and integration work are closed.

## 2026-12-01 — Feature E plan API implementation

- Implemented public and admin plan endpoints on `feature/subscription-plans`, using the existing schema, shared permissions and activity log. Added same-Grandma Box validation and subscription-reference conflict handling.
- Verification on `mouna_test`: `npx vitest run src/modules/subscriptions/subscription-plans.service.spec.ts` passed 4/4; `npx vitest run test/subscription-plans-database.integration.spec.ts` passed 10/10 with `NODE_ENV=test` and test DB configuration; `npm run test:e2e -- test/subscription-plans.e2e-spec.ts` passed 1/1 with test DB and application configuration. The HTTP test covers real guards, validation, CRUD, public projection, audit and a referenced-plan 409.
- `npm run test` with `NODE_ENV=test` and `DB_DATABASE=mouna_test` passed 238 tests, with 10 skipped. `npm run build`, `npm run lint`, and `npm run api:lint` passed; lint reported existing warnings and API lint reported 49 warnings.
- Full `npm run test:e2e` was rerun with `NODE_ENV=test`, `DB_DATABASE=mouna_test`, application test configuration, and temporary Redis 7 at localhost. Four files passed, two skipped, and two failed: 22 tests passed, 21 skipped, and 13 failed. The failing checkout reference and delivery availability requests expected public access but received 401. The corresponding delivery and payment reference controllers lack `@Public()` metadata under the global authentication guard. Subscription plan E2E passed. Redis was stopped after the run. No migration was changed.
- Follow-up: marked the four documented reference and availability GETs `@Public()` and reran `npm run test:e2e` with `NODE_ENV=test`, `DB_DATABASE=mouna_test`, test application configuration and temporary localhost Redis 7. Six files passed and two skipped, with 35 tests passed and 21 skipped. `npm run build` and `npm run lint` passed with existing lint warnings. Redis was stopped after the run.
- Final DB-required rerun: `node --import dotenv/config ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts`, with `NODE_ENV=test`, `DB_DATABASE=mouna_test`, `MONAT_REQUIRE_DB=1`, test application configuration and temporary Redis 7. All eight files passed, with 55 tests passed and one skipped. The skipped auth throttling case requires `AUTH_E2E_THROTTLE=1`. Redis was stopped afterward.
- Pending: the effect of an unavailable Grandma on plan visibility and enforcement when a linked box's Grandma changes after plan creation. Checkout and subscription lifecycle work remain with the broader Subscriptions feature. The Feature E slice is not Verified.

## 2026-12-01 — Feature E Subscription Plans P1 assessment

- Reviewed the existing plan entity, plan migration, subscription foreign key, module registration, Swagger fields and existing database test coverage. No database migration was added.
- Next: implement the plan service and seven documented HTTP operations, including same-Grandma Box validation and transactional audit. Verify the plan slice and update its status after the required tests pass.
- Tests: not run in this assessment. The earlier database test results are recorded below.

## 2026-12-01 — Q7 implementation reverted

- Reverted the Q7 implementation at the user's request. Rolled back the Q7 migration on `mouna_test` and restored the previous category schema, seed, and update behavior. Current product writes enforce the stored `allows_shipping` flag. Permanent cooked-food enforcement remains pending.
- Build passed. `npm.cmd run db:test:migration:check` reported no schema drift after the rollback. Swagger matches the branch version.

## 2026-12-01 — Q7 cooked-food shipping decision

- The seeded cooked-food category always disallows shipping, including after a rename. Other categories retain editable shipping eligibility.
- Pending enforcement: identify the seeded category by a stable identity and reject attempts to enable shipping. The current implementation still reads the stored `allows_shipping` flag. This entry records the policy decision only.

## 2026-12-01 — Final local DEV2 verification

- Replaced the remaining integration TODOs with coverage for authenticated audio and image uploads, voice creation and QR permissions, missing admin products, and Season audit rollback. Removed placeholders already covered by the guard, HTTP, and database suites.
- Build and lint passed. Lint reported warnings. With `NODE_ENV=test`, `DB_DATABASE=mouna_test`, and `MONAT_REQUIRE_DB=1`, the focused run passed 55 tests: `npm.cmd test -- test/products.integration.spec.ts test/catalog-activity.integration.spec.ts src/modules/catalog src/modules/grandmas src/common/guards/guards.spec.ts --maxWorkers=2`.
- The four feature E2E suites passed 23 tests: `npm.cmd run test:e2e -- test/app.e2e-spec.ts test/catalog.e2e-spec.ts test/grandmas.e2e-spec.ts test/grandma-audio.e2e-spec.ts --maxWorkers=1`. Both runs completed without skips or TODOs.
- Grandmas passed its required verification. Categories and seasons and Products and boxes remain Implemented while Q7 is open. Live S3 delivery still requires deployment configuration. Swagger matches the branch version.

## 2026-12-01 — DEV2 contract and deployment follow-up

- Restored the existing Swagger descriptions at the user's request. Runtime authorization follows ADR-019.
- Documented the media object prefixes, runtime write access, and delivery origins required for production S3. Added commented production settings to `.env.example`.
- Clarified Q7. Product writes enforce the approved category flag. A permanent restriction for the seeded cooked-food category still needs a policy decision and a stable identifier.
- Test changes and runs are deferred to the final verification step. Live S3 verification also requires the deployment configuration.

## 2026-12-01 — DEV2 admin route integration

- Registered Grandma, recipe, voice, audio, Product and image admin controllers. Database mutations use the Identity activity writer in their transaction. Grandma status changes and Product price, stock, availability and publishing changes check field permissions after locking the saved row. Admin product creation requires the price/stock key because price is required, and non-draft creation also requires the publish key.
- Shared pagination, Arabic catalog messages and the configured store-date provider across the affected features. Added Orders and Subscriptions schema modules to AppModule so TypeORM can resolve the existing payment relations at startup.
- Verification on `mouna_test`: the AppModule, Catalog, Grandmas and Grandma audio E2E suites passed (23 passed, 2 TODO). The AppModule test covers HTTP 401/403, Category and Season audit writes, and denied and allowed Grandma and Product field edits. The focused Vitest run across both feature modules, guards, product integration and activity integration passed (54 passed, 13 TODO). Build and lint passed, with lint warnings.
- The features are Implemented. Deployment media delivery verification and the existing Q7 cooked-food category decision remain open. The product-create Swagger description still names the retired `boxes_gifts` key. Runtime uses the approved product permission keys.

## 2026-12-01 — Category and season activity integration

- Added an Identity-owned transactional ActivityLog service and connected category/season mutations with the authenticated actor. Registered their admin controllers with the existing permission guard; Grandma and Product controllers remain unregistered pending their own integration.
- Verification: `npm.cmd run build` and targeted catalog/guard tests passed. `npm.cmd run test:e2e -- test/catalog.e2e-spec.ts` passed on `mouna_test` (10 passed, 3 TODO). `npm.cmd test -- test/catalog-activity.integration.spec.ts --maxWorkers=1` passed on `mouna_test` (1 test), verifying activity commit and failed-log rollback. Real authenticated HTTP and season logging tests remain open.

## 2026-12-01 — Grandma and Product route permission metadata

- Added the existing `RequirePermission` decorator to 21 prepared Grandma, recipe, voice, audio-upload, product, and image-upload admin operations. Controllers remain unregistered while activity logging and field permissions are integrated.
- Verification: `npm.cmd run build` passed; `npm.cmd test -- src/common/guards/guards.spec.ts src/modules/grandmas/admin-grandmas.controller.spec.ts src/modules/grandmas/admin-voices.controller.spec.ts src/modules/catalog/admin-products.controller.spec.ts --maxWorkers=2` passed (17 passed, 7 TODO). Guard tests exercise each handler's real metadata with allowed and denied admin permissions.

## 2026-12-01 — DEV2 guard metadata

- Applied existing `RequirePermission` metadata to prepared admin Category and Season operations, with OR permission for lists and `products.create_edit` for writes. Controllers remain unregistered pending transactional activity integration.
- Verified real guard metadata for public Category, Season, Grandma and voice controllers, as well as prepared Category and Season admin operations. Verified Grandma response metadata excludes `avg_rating` under ADR-029.
- Tests: `npm.cmd test -- src/common/guards/guards.spec.ts src/modules/catalog/categories.controller.spec.ts src/modules/grandmas/grandma-detail.controller.spec.ts --maxWorkers=2` passed (15 tests); `npm.cmd test -- src/common/guards/guards.spec.ts src/modules/catalog/admin-categories.controller.spec.ts src/modules/catalog/admin-seasons.controller.spec.ts --maxWorkers=2` passed (18 passed, 4 TODO). Admin HTTP registration and audit integration remain open.

## 2026-12-01 — DEV2 storage and owning-module integration

- Connected the prepared Grandma audio upload controller to shared `MediaStorage` and imported `StorageModule` into GrandmasModule. The protected upload route remains unregistered pending permission integration.
- Product writes now use manager-aware reads exported by CategoryService and GrandmasService for category shipping and active voice ownership, preserving the product transaction.
- Verification: `npm.cmd run build` passed; `npm.cmd run test:e2e -- test/grandma-audio.e2e-spec.ts` passed (1 test); `npm.cmd test -- test/products.integration.spec.ts --maxWorkers=1` passed against `mouna_test` (3 tests). Remaining feature work is recorded in DEV2-PENDING.md.

## 2026-12-01 — Public catalog guard integration and Grandma rating cleanup

- Applied the existing `@Public()` decorator to Category, Season, Grandma list/detail, and voice page controllers. Removed the obsolete Grandma rating response field and controller TODOs under ADR-029.
- Verification: `npm.cmd run build` passed; `npm.cmd test -- src/modules/catalog/categories.controller.spec.ts src/modules/catalog/seasons.controller.spec.ts src/modules/grandmas/grandma-detail.controller.spec.ts src/common/guards/guards.spec.ts --maxWorkers=2` passed (14 passed, 3 TODO).
- Remaining: admin permission and activity writer integration, shared helpers, audio storage, owning-module reads, and full feature verification. These features remain In Progress.

## 2026-11-30 — Database layer documentation alignment (pre-PR audit)

- Authority: user documentation-only task on `feature/database-layer`; inspection of `src/database/migrations/`, order and subscription entities/modules, integration specs, and `IMPLEMENTATION_STATUS.md`.
- Scope: Corrected `docs/features/orders.md`, `docs/features/subscriptions.md`, this file (implementation summaries), and `docs/database/DATABASE_MIGRATIONS.md` (stale empty-migrations claim). No migrations, entities, modules, tests, Swagger, or application code.
- Contract/schema: none (documentation only).
- Verification: not applicable (no tests run for this change). Database integration results below are unchanged from prior entries.
- Remaining: Feature HTTP/API layers and **Verified** status for Orders and Subscriptions stay open per `IMPLEMENTATION_STATUS.md`.

## 2026-11-30 — Orders database layer (migrations and entities)

- Authority: `docs/database/DATABASE_DESIGN.md` § Order, OrderItem, and related detail tables; ADR-028 (O1/O2); `docs/features/orders.md`.
- Scope: Forward migration `1796002000004-CreateOrdersTables` (`orders`, `order_items`, `order_shipping_details`, `order_event_details`, `order_gift_details`, `order_status_histories`; order enums; FK/CHECK/index definitions). Six entities in `OrdersModule` with `TypeOrmModule.forFeature` only (not wired into `AppModule` per G10). Database integration tests in `test/orders-database.integration.spec.ts`. No HTTP controllers, services, stock rules, Socket.IO gateway, or commit/push in this layer.
- Contract/schema: Migration `1796002000004`; OpenAPI unchanged.
- Verification: `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/orders-database.integration.spec.ts` — **10/10 passed** on `mouna_test` (30 Nov 2026; see recovery and reversibility-hardening entries below). Later combined run with subscriptions suite: **25/25 passed**.
- Remaining: Order preview/create/cancel HTTP, admin fulfillment, state-machine enforcement, realtime monitoring, and feature E2E tests. Feature **In Progress**, not **Verified**.

## 2026-11-30 — Subscriptions database layer P2 (`subscriptions` cluster)

- Authority: `docs/database/DATABASE_DESIGN.md` § Subscription, SubscriptionDelivery, SubscriptionCancellationRequest; `docs/features/subscriptions.md`; migration graph after P1 `1796002000003`.
- Scope: Forward migration `1796002000005-CreateSubscriptionsTables` (`subscriptions`, `subscription_deliveries`, `subscription_cancellation_requests`; subscription enums; FK/CHECK/index definitions). Entities `Subscription`, `SubscriptionDelivery`, and `SubscriptionCancellationRequest` registered in `SubscriptionsModule` with P1 `SubscriptionPlan` (`TypeOrmModule.forFeature` only; not wired into `AppModule` per G10). Database integration tests in `test/subscriptions-database.integration.spec.ts`. No subscription HTTP APIs, activation date generation, jobs, or business logic.
- Contract/schema: Migration `1796002000005`; OpenAPI unchanged.
- Verification: `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/subscriptions-database.integration.spec.ts` — **15/15 passed** on `mouna_test` (30 Nov 2026; see recovery and reversibility-hardening entries below). P1 plans suite: **10/10 passed** (`test/subscription-plans-database.integration.spec.ts`, recorded under Subscription plans database layer).
- Remaining: Subscription HTTP layer, payment activation, delivery generation, cancellation workflow, G10 `AppModule` registration, and feature acceptance tests. Feature **In Progress**, not **Verified**.

## 2026-11-30 — Orders/Subscriptions reversibility hardening (isolated disposable DB)

- Authority: user test-hardening task; `test/database/migrations.spec.ts` (CLI disposable pattern); `docs/engineering/TESTING_STRATEGY.md` § Migrations in tests.
- Scope: Added `test/helpers/isolated-migration-database.ts` (`withIsolatedMigrationDatabase`, `describeIsolatedReversibility`). Moved destructive `down()`/`up()` reversibility cases out of shared `mouna_test` into per-run disposable `_test` databases (full `migration:run`, then `DROP DATABASE` in outer `finally`). CRUD/schema assertions unchanged on `mouna_test`.
- Contract/schema: none (test-only).
- Verification: `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/orders-database.integration.spec.ts test/subscriptions-database.integration.spec.ts` — **25/25 passed** (23 shared `mouna_test` assertions + 2 isolated reversibility). Post-run check: `orders`, `order_items`, `subscriptions`, `subscription_deliveries`, `payment_transactions`, `refunds`, `reviews`, and `migrations` present on `mouna_test`.
- Remaining: Other integration suites (e.g. `reviews-database`, `subscription-plans-database`) still run reversibility on shared `mouna_test`; isolated helper is available for them. `CREATE DATABASE` on the server requires sufficient PostgreSQL role privileges.

## 2026-11-30 — `mouna_test` recovery and Orders/Subscriptions reversibility tests

- Authority: user recovery and test-correction task; `docs/database/DATABASE_MIGRATIONS.md § Rollback, Environments and test isolation`; prior failure entry below; migrations `1796002000004`–`1796002000007`.
- Scope: Test-only changes in `test/orders-database.integration.spec.ts` and `test/subscriptions-database.integration.spec.ts`. Reversibility cases call `down()` / `up()` on later dependent migrations in the test runner session before rolling back the target migration, then restore dependents in `finally` (no migration-file or schema changes; `migrations` table untouched by direct `MigrationInterface` calls). No entity, application, commit, or push changes.
- Database identity: `DB_DATABASE=mouna_test` from `.env.test`; `SELECT current_database()` = **`mouna_test`** before recovery, after recovery, and after both suites.
- Recovery (pre-test): Partial rollback from the earlier failed runs left `orders` / `subscriptions` without child tables while `payment_transactions`, `refunds`, and `reviews` remained. No project `db:reset` script exists (`DATABASE_MIGRATIONS.md` documents a future `db:reset` as dev/test only). Safe path: connect to admin database `postgres`, assert target name is exactly `mouna_test`, `DROP DATABASE` + `CREATE DATABASE`, then `npm run db:test:migration:run`. Post-recovery: **19** migrations applied; expected tables present (`order_items`, `orders`, `subscriptions`, `subscription_cancellation_requests`, `payment_transactions`, `refunds`, `reviews`).
- Reversibility coverage: **genuinely executed** — Orders reversibility runs `CreateReviewsTable1796002000007` and `CreatePaymentTransactionsAndRefunds1796002000006` `down()` first; Subscriptions runs `CreatePaymentTransactionsAndRefunds1796002000006` `down()` first; same assertions as before (FK, CHECK, enum, column, index, CRUD unchanged).
- Verification:
  - `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/orders-database.integration.spec.ts` — **10/10 passed**.
  - `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/subscriptions-database.integration.spec.ts` — **15/15 passed**.
  - Post-suite schema check on `mouna_test`: all parent/child tables listed above present; **19** rows in `migrations`; no partial rollback.
- Remaining: Orders and Subscriptions database layers are not marked **Verified** in feature docs until broader HTTP/API and feature-file criteria pass; this entry only closes the reversibility / shared-DB test-gap for these two suites.

## 2026-11-30 — Orders and Subscriptions database integration test verification (superseded)

- Authority: user verification task; existing `test/orders-database.integration.spec.ts` and `test/subscriptions-database.integration.spec.ts`; migrations `1796002000004-CreateOrdersTables`, `1796002000005-CreateSubscriptionsTables`; `1796002000006` / `1796002000007` FK dependencies documented in `IMPLEMENTATION_PROGRESS.md`.
- Scope: Execute PostgreSQL integration suites only. No schema, migration, entity, API, assertion, commit, or push changes.
- Verification (against `mouna_test`, `NODE_ENV=test` loads `.env.test` via `validateDatabaseEnvironment` / `data-source` import):
  - Pre-check: `npx cross-env NODE_ENV=test node --import tsx ./node_modules/typeorm/cli.js migration:show -d src/database/data-source.ts` — all migrations including `CreateOrdersTables1796002000004` and `CreateSubscriptionsTables1796002000005` already applied; `SELECT current_database()` confirmed **`mouna_test`** (`DB_DATABASE=mouna_test`).
  - `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/orders-database.integration.spec.ts` — **failed**: 9 passed, **1 failed** (`rolls back the migration down and up without dropping parent tables`). `CreateOrdersTables1796002000004.down` errors with `cannot drop table orders because other objects depend on it` (`payment_transactions` / `refunds` from `1796002000006`, and `reviews` from `1796002000007`). Suite `afterAll` cleanup then failed: `relation "order_status_histories" does not exist` (partial `down()` dropped child tables). **Left `mouna_test` inconsistent** (e.g. `orders` present without `order_items`; payment/review tables still present).
  - `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/subscriptions-database.integration.spec.ts` — **failed**: 14 passed, **1 failed** (same reversibility case). `cannot drop table subscriptions because other objects depend on it` (payment cluster FKs). `afterAll` failed: `relation "subscription_cancellation_requests" does not exist`. Same partial-rollback side effect on `mouna_test`.
- Classification: **assertion / test design vs. applied migration graph** — isolated `down()` on migration 0004/0005 is incompatible with later applied migrations on a fully migrated database; not a missing `_test` gate or unset `DB_*` env.
- Remaining: Superseded by **2026-11-30 — `mouna_test` recovery and Orders/Subscriptions reversibility tests** above.

## 2026-11-30 — Reviews database layer

- Authority: user task spec; `docs/database/DATABASE_DESIGN.md § Review`; ADR-018; `docs/features/reviews.md`.
- Scope: Forward migration `1796002000007-CreateReviewsTable` (`reviews` with `PK_reviews`, `UQ_reviews_order_id`, `FK_reviews_order` ON DELETE RESTRICT, `CHK_reviews_rating`, timestamptz timestamps without default on `published_at`). Added `Review` entity only (no module wiring or `AppModule` registration). Database integration tests in `test/reviews-database.integration.spec.ts`. No APIs, services, controllers, or commit/push.
- Contract/schema: Migration `1796002000007`; OpenAPI unchanged.
- Verification: `npm run build` passed. `npm run lint` passed (pre-existing warnings only). `npm run db:test:migration:run` applied `CreateReviewsTable1796002000007` on `mouna_test`. `NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/reviews-database.integration.spec.ts` passed 8 tests. `npm run test:migrations` passed 9 tests, 5 skipped. `npm run db:test:migration:check` failed with pre-existing delivery/payment CHECK and order-index drift unrelated to `reviews`.
- Remaining: Review HTTP layer, ownership and delivered-order rules, aggregate queries, `AppModule` registration.

## 2026-11-30 — Payments database cluster

- Authority: user task spec; `docs/database/DATABASE_DESIGN.md § Payment transactions and refunds`; ADR-005; `docs/api/swagger.yaml § PaymentTransaction, Refund`.
- Scope: Forward migration `1796002000006-CreatePaymentTransactionsAndRefunds` (`payment_transaction_status` enum, `payment_transactions`, `refunds` with XOR checks, `UQ_payment_transactions_gateway_reference`, `chk_refund_amount`, FK RESTRICT). Added `PaymentTransaction` and `Refund` entities; extended `PaymentsModule` `TypeOrmModule.forFeature`. Database integration tests in `test/payments-database.integration.spec.ts`. No APIs, webhooks, AppModule registration, or commit/push.
- Contract/schema: Migration `1796002000006`; OpenAPI unchanged.
- Verification: `npm run build` passed. `npm run lint` passed (pre-existing warnings only). `npm run db:test:migration:run` applied `CreatePaymentTransactionsAndRefunds1796002000006` on `mouna_test`. `NODE_ENV=test MONAT_REQUIRE_DB=1 npx vitest run test/payments-database.integration.spec.ts` passed 9 tests. `npm run test:migrations` passed 9 tests, 5 skipped.
- Remaining: Payment HTTP layer, gateway port/fake adapter, webhook, business rules (one succeeded per parent, refund caps).

## 2026-11-30 — Orders database decisions O1 and O2 (documentation)

- Authority: product decisions O1 and O2; ADR-028; `docs/database/DATABASE_DESIGN.md § Order, OrderItem`; `docs/api/swagger.yaml § OrderItem, Order`.
- Scope: Documented `order_items.product_name` as `varchar(200)` snapshot of `products.name`; documented removal of `reject_reason` and single `cancel_reason` field. OpenAPI `info.version` raised to 3.3.0; removed `reject_reason` from `Order` schema. No migrations, entities, or API implementation.
- Verification: `npm run api:lint` passed (49 pre-existing warnings). No feature tests; documentation-only change.
- Remaining (superseded): Orders database layer and passing integration suite — see **Orders database layer (migrations and entities)** and recovery entries above.

## 2026-11-30 — Subscription plans database layer (P1)

- Authority: ADR-027; `docs/database/DATABASE_DESIGN.md § SubscriptionPlan`; `docs/api/swagger.yaml § SubscriptionPlan, PlanType, PlanAvailabilityStatus`; `originals/Monat_AlJaddat_ERD_v2.md § 1.4`.
- Scope: Forward migration `1796002000003-CreateSubscriptionPlansTable` (`plan_type`, `plan_availability_status`, FKs to `grandmas`, optional `seasons`, mandatory `boxes.product_id`, positive duration/delivery CHECKs). Added `SubscriptionPlan` entity and minimal `SubscriptionsModule` (`TypeOrmModule.forFeature` only; not wired into `AppModule` per G10). Database integration tests cover migration reversibility, FK/CHECK/enum enforcement, and independent plan price. No APIs at P1; P2 `subscriptions` cluster added later (see **Subscriptions database layer P2** above). No commit/push in the P1 task.
- Verification: `npm run build` passed. `npm run lint` passed (existing warnings only). `npm run db:test:migration:run` applied `CreateSubscriptionPlansTable1796002000003` on `mouna_test`. `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/subscription-plans-database.integration.spec.ts` passed 10 tests. `npm run test:migrations` passed 9 tests, 5 skipped (DB-gated suite).
- Remaining (P2 superseded 30 Nov 2026): Subscription HTTP layer, G10 `AppModule` registration, and feature acceptance tests. P2 `subscriptions` cluster — see **Subscriptions database layer P2** above.

## 2026-11-30 — SystemSetting launch numerics correction

- Authority: `originals/Monet_AlJaddat_Complete_Merged_Spec_v2.md §26`; Q23 in `OPEN_QUESTIONS.md`; `DATABASE_DESIGN.md § Seed data`.
- Scope: Forward migration `1796002000002-ClearSystemSettingLaunchNumericDefaults` (nullable columns, clear singleton numerics to `NULL`, safe `down()` with NULL guard). Updated `SystemSetting` entity nullability. Extended `test/identity-database.integration.spec.ts` assertions and rollback coverage. Documented Q23 and seed/historical-constant distinction. Did not modify `1796002000000-SeedIdentityPermissionsAndSystemSettings`, `system-setting-seed.ts`, or any prior migration.
- Verification: `npm run build` and `npm run lint` passed (existing warnings only). `npm run db:test:migration:run` applied the new migration on `mouna_test`. `NODE_ENV=test MONAT_REQUIRE_DB=1 npx vitest run test/identity-database.integration.spec.ts` passed 11 tests. `npm run test:migrations` passed 9 tests (5 skipped without DB).
- Remaining: Platform owner must approve and backfill `payment_deadline_minutes` and `commission_rate` before checkout expiry and dues features can rely on them.

## 2026-11-30 — Identity database layer Step 1 (permissions, settings, addresses)

- Authority: `docs/product/USER_ROLES_AND_PERMISSIONS.md`; `docs/database/DATABASE_DESIGN.md § Seed data, Address-book limit`; `originals/Monat_AlJaddat_ERD_v2.md § 2.1 Address, 3.1`; ADR-019, ADR-025.
- Scope: Forward migration `1796002000000-SeedIdentityPermissionsAndSystemSettings` (26 permission keys, singleton `SystemSetting`, idempotent upserts). Forward migration `1796002000001-CreateAddressesTable` with FKs, `uq_user_default_address`, and `idx_addresses_active_by_user`. Added `Address` entity and Identity module registration. Left empty `1795972489757-SeedPermissions.ts` untouched. No address HTTP implementation.
- Verification: `npm run build` and `npm run lint` passed (existing warnings only). `npm run db:test:migration:run` applied both new migrations on `mouna_test`. `NODE_ENV=test MONAT_REQUIRE_DB=1 npx vitest run test/identity-database.integration.spec.ts` passed 9 tests. `npm run db:test:migration:check` still reports pre-existing delivery/payment check-name drift unrelated to `addresses`.

## 2026-11-30 — Categories and seasons: handoff test rerun

- Scope: Reran application verification after the documentation handoff review, using the configured PostgreSQL `_test` database.
- Verification: `npm.cmd run build` passed. With `NODE_ENV=test` and `MONAT_REQUIRE_DB=1`, `npm.cmd test` passed 41 tests with 10 TODO, and `npm.cmd run test:e2e` passed 11 tests with 3 TODO.
- Remaining: G1, G2, G3, G4 and U3 are open. TODO tests have not passed; the feature remains In Progress.

## 2026-11-30 — Categories and seasons: public season timezone

- Authority: user selected `Asia/Damascus`; `docs/features/categories-and-seasons.md § 5`; `docs/api/swagger.yaml § /seasons`.
- Scope: Added a module-local `StoreDate` provider using `STORE_TIMEZONE` and the approved Damascus default. Registered the public season controller. Invalid timezone settings fail on provider initialization. The shared date provider remains pending under U3.
- Verification: `npm.cmd run build` and `npm.cmd run lint` passed; lint reported two existing warnings. With `NODE_ENV=test` and `MONAT_REQUIRE_DB=1`, `npm.cmd test` passed 41 tests with 10 TODO, and `npm.cmd run test:e2e` passed 11 tests with 3 TODO. E2E also passed with `STORE_TIMEZONE=UTC`, exercising the configuration override. Tests include Damascus date boundaries and the registered public route against PostgreSQL.
- Remaining: G1, G2, G3, G4 and U3 remain open. Admin controllers stay unregistered until guard and activity writer integration. TODO tests are not counted as passed.

## 2026-11-30 — Categories and seasons: independent close-phase review

- Authority: `docs/features/categories-and-seasons.md § 3–4, 10, 15–16`; `docs/engineering/SECURITY.md § Authorization, Input and data, Feature review`; `docs/planning/plans/DEV2-ROADMAP.plan.md § 8`.
- Scope: Reviewed the feature security and acceptance criteria and corrected the documented category and season read permission to match Swagger and the user's decision. Admin controllers remain unregistered; the timezone-dependent public season controller remains unregistered.
- Verification: `npm.cmd run build` passed; `npm.cmd run lint` passed with two existing migration warnings; `npm.cmd run api:lint` passed with 52 warnings. With `NODE_ENV=test` and `MONAT_REQUIRE_DB=1`, `npm.cmd test` passed 38 tests with 10 TODO, and `npm.cmd run test:e2e` passed 10 tests with 3 TODO. `npm.cmd run db:test:migration:check` reported no schema changes. The migration was already applied, reverted, and reapplied during P1; the seeded test database was not reverted again.
- Pending review: `git grep -n 'TODO(dev' -- src` had no matches because the catalog files are untracked. `rg` confirmed all open catalog markers correspond to G1, G2, G3, G4 or U3; resolved U2 and U7 have no remaining markers.
- Remaining: G1, G2, G3, G4 and U3, including real authorization, audit, timezone and Arabic validation. Seed identity remains based on editable names. P5 and feature verification remain incomplete.

## 2026-11-30 — Categories and seasons: application E2E smoke test

- Authority: `docs/features/categories-and-seasons.md § 15–16`; `docs/api/swagger.yaml § /categories`; `docs/planning/plans/DEV2-ROADMAP.plan.md § 15`.
- Scope: Replaced the outdated root-route smoke test with a test of the documented public category route through `AppModule`. Test-only TypeORM options use Nest's registered entity classes instead of loading source globs twice. No application routes or database configuration changed.
- Verification: `npm.cmd run test:e2e` with `NODE_ENV=test` and `MONAT_REQUIRE_DB=1` passed 10 tests with 3 TODO. `npm.cmd test` under the same test-database configuration passed 38 tests with 10 TODO. `npm.cmd run lint` passed with two existing warnings.
- Remaining: G1, G2, G3, G4 and U3 remain open. The dependency-specific TODO tests are not counted as passed, and the feature remains In Progress.

## 2026-11-30 — Categories and seasons: name validation

- Authority: `docs/api/swagger.yaml § CategoryInput, SeasonInput`; `docs/features/categories-and-seasons.md § 9`.
- Scope: Preserve the incoming `name` value before validation so implicit conversion cannot turn numeric names into valid strings. Added PostgreSQL-backed HTTP assertions for category and season inputs.
- Verification: `npx.cmd vitest run --config vitest.config.e2e.ts test/catalog.e2e-spec.ts` with the test database passed 9 tests with 3 TODO. `npm.cmd run build` and `npm.cmd run lint` passed; lint reported two existing warnings.
- Remaining: G1, G2, G3, G4 and U3. The existing full E2E root-route failure remains unresolved.

## 2026-11-30 — Categories and seasons: independent HTTP checks

- Authority: `docs/features/categories-and-seasons.md § 9, 15–16`; `docs/api/swagger.yaml § /categories, /seasons, /admin/categories, /admin/seasons`; user direction to continue independent work.
- Scope: Test-only registration of prepared controllers using fake audit and date providers. PostgreSQL-backed HTTP tests cover category and season writes, read shapes, validation, duplicate conflicts, missing IDs, and public season pagination. Production registrations are unchanged.
- Verification: `npx.cmd vitest run --config vitest.config.e2e.ts test/catalog.e2e-spec.ts` with the configured test database passed 9 tests with 3 TODO. `npm.cmd run lint` passed with two pre-existing warnings.
- Remaining: G1, G2, G3, G4 and U3. The full E2E suite's existing root-route test remains failing as recorded below. The seed uses editable names as its identity.

## 2026-11-30 — Categories and seasons: category seed wiring and verification

- Authority: user task; `docs/features/categories-and-seasons.md § 18`; `docs/database/DATABASE_MIGRATIONS.md § Seeding`; ADR-025.
- Scope: npm scripts `db:seed:categories`, `db:test:seed:categories`, `db:seed:categories:prod`; PostgreSQL integration test for `seedCategories` idempotency, admin preservation, and unrelated-row safety. Database and ADR docs updated. No change to `applyReferenceSeed`, seed SQL, entities, or migrations.
- Contract/schema: none.
- Shared docs: `DATABASE_DESIGN.md`, `DATABASE_MIGRATIONS.md`, ADR-025, `categories-and-seasons.md`, `IMPLEMENTATION_STATUS.md`.
- Verification: `npm run build` passed. `npm run lint` passed (5 pre-existing warnings). `npm run db:test:seed:categories` exited 0 on `mouna_test`. `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/categories-seed-database.integration.spec.ts` passed 5 tests after `data-source` import loads `.env.test`. `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/catalog-database.integration.spec.ts` passed 22 tests. With `.env.test` values in the process environment, `vitest run --config vitest.config.e2e.ts test/catalog.e2e-spec.ts` passed 10 tests with 3 TODO (including the existing temp-table category seed case). `vitest run test/database/migrations.spec.ts` with `MONAT_REQUIRE_DB=1` passed 13 of 14 tests; `passes create and generate arguments through npm scripts` failed with pre-existing migration drift (exit 0 vs expected 1).
- Remaining: Q7; Catalog feature and categories/seasons API not Verified; product-side cooked-food identification; rename limitation on seed identity.

## 2026-11-30 — Categories and seasons: initial shipping flags

- Authority: user decision; `docs/features/categories-and-seasons.md § 5`; `docs/database/DATABASE_MIGRATIONS.md § Seeding`.
- Scope: Explicit category reference seed creates active `طبخات` with `allows_shipping=false`, and `مونة` and `صناديق` with `allows_shipping=true`. Existing names and their admin-edited values are preserved. No application boot seed or previously applied migration was changed.
- Verification: `npm.cmd run build` and `npm.cmd run lint` passed; lint reported two existing warnings. PostgreSQL-backed `npx.cmd vitest run --config vitest.config.e2e.ts test/catalog.e2e-spec.ts` passed 7 tests with 3 TODO. `node --import tsx src/database/seeds/seed-categories.ts` ran twice on `mouna_test`; the three expected rows and values were verified.
- Remaining: Seed identity uses mutable category names; renaming an initial category and rerunning the seed can recreate its old name. Product-side shipping validation, timezone, shared integrations and full E2E remain pending.

## 2026-11-30 — Categories and seasons: independent P4 checks

- Authority: `docs/features/categories-and-seasons.md § 9–10, 16`; user instruction to continue independent work.
- Scope: PostgreSQL-backed tests for public visibility, duplicate create and update, audit callback rollback, missing category, and season status filtering and pagination. Three dependency-specific E2E cases remain TODO.
- Verification: `npx.cmd vitest run --config vitest.config.e2e.ts test/catalog.e2e-spec.ts` with the test database configured passed 6 tests with 3 TODO. `npm.cmd test` with `MONAT_REQUIRE_DB=1` passed 38 tests with 10 TODO. `npm.cmd run lint` passed with two existing warnings. `npm.cmd run test:e2e` with `NODE_OPTIONS=--import=tsx` failed because the existing `test/app.e2e-spec.ts` expects `GET /` to return 200 while `AppModule` does not register `AppController` and returns 404; catalog tests passed in that run. Without the loader, the existing AppModule E2E setup also failed to import TypeScript entity paths.
- Remaining: Initial category seeds need `allows_shipping` decisions for pantry and boxes. G1, G2, G3, G4 and U3 remain open; full E2E is not passing. P3 and P4 remain incomplete.

## 2026-11-30 — Categories and seasons: admin season contract correction

- Authority: user direction to follow Swagger; `docs/api/swagger.yaml § /admin/seasons`.
- Scope: Changed the prepared admin season list to return `SeasonAdmin[]` without pagination parameters. The controller remains unregistered pending G1, G2 and U3.
- Verification: `npm.cmd run build`, `npm.cmd run lint` and `npm.cmd run api:lint` passed. Lint reported two existing warnings and API lint reported 52 warnings. A concurrent full test run timed out in one database configuration test; an isolated PostgreSQL-backed `npm.cmd test` run passed 38 tests with 10 TODO.
- Remaining: G1, G2, G3, G4 and U3. The mismatch between Swagger and ADR-022 remains documented; the user directed implementation to follow Swagger.

## 2026-11-30 — Categories and seasons: admin season list

- Authority: user decision to paginate; `docs/planning/plans/DEV2-ROADMAP.plan.md § 12, U2`; `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`.
- Scope: Prepared the unregistered admin season list with `page`, `limit`, validation, permission metadata and pagination tests. Swagger remains unchanged for this route and U2 remains open.
- Verification: `npm.cmd run build`, `npm.cmd run lint` and `npm.cmd run api:lint` passed; lint reported two existing warnings and API lint reported 52 warnings. A concurrent `npm.cmd test` run timed out in one database configuration test; an isolated rerun with `MONAT_REQUIRE_DB=1` passed 39 tests with 11 TODO.
- Remaining: G1, G2, G3, G4, U2 and U3. P3 is not complete while the admin season response differs from Swagger and the shared integrations are absent.

## 2026-11-30 — Categories and seasons: approved shipping field

- Authority: user approval; `docs/api/swagger.yaml § CategoryAdmin, CategoryInput`; `docs/features/categories-and-seasons.md § 3–5`.
- Scope: OpenAPI 3.1.0 requires `allows_shipping` in admin category inputs and responses. Prepared unregistered admin category and season create/update controllers, local audit ports, validation and controller tests. Admin season list awaits U2.
- Verification: `npm.cmd run build` passed, `npm.cmd run lint` passed with two pre-existing warnings, and `npm.cmd run api:lint` passed with 52 warnings. `npm.cmd test` with `MONAT_REQUIRE_DB=1` passed 37 tests with 11 TODO tests.
- Remaining: G1, G2, G3, G4, U2, U3. U7 is done for A. Category and season admin controllers remain unregistered, as does the public season controller.

## 2026-11-30 — Categories and seasons: P3 partial HTTP

- Authority: `docs/api/swagger.yaml § /categories, /seasons, /admin/categories, CategoryInput`; `docs/planning/plans/DEV2-ROADMAP.plan.md § 8`.
- Scope: Registered public category read controller, prepared public season and admin category read controllers, and controller tests. The latter controllers are unregistered until their dependencies land. Category writes and admin season controllers remain outstanding.
- Verification: `npm.cmd run build` passed; `npm.cmd run api:lint` passed with 52 existing warnings; `npm.cmd test` passed 28 tests with 5 database tests skipped and 8 pending TODO tests.
- Remaining: G1, G2, G3, G4, U3 and U7. Swagger `CategoryInput` does not accept `allows_shipping`, while the approved database column is required. No default was chosen. Public seasons need a store-local date source and admin routes need the permission guard.

## 2026-11-30 — Categories and seasons: P2 domain

- Authority: `docs/features/categories-and-seasons.md § 5, 9, 13, 16`; `docs/product/BUSINESS_LOGIC.md § Catalog rules`; `docs/planning/plans/DEV2-ROADMAP.plan.md § 8`.
- Scope: Catalog module, category and season services, transactional audit callback contracts, computed season status, paginated filtering, and unit tests. HTTP registration remains for P3.
- Verification: `npm.cmd run build` passed. `npm.cmd run lint` passed with two existing warnings in `SeedPermissions`. `npm.cmd test` with `MONAT_REQUIRE_DB=1` passed 30 tests, with 4 pending TODO tests.
- Remaining: pending G2, G3, G4 and U3 in `DEV2-PENDING.md`. The selected id-ascending order is temporary until the documented ordering is settled. Seed data and HTTP remain outstanding.

## 2026-11-30 — Categories and seasons: P1 schema

- Authority: `docs/features/categories-and-seasons.md § 5, 9`; user-approved `Category.allows_shipping`; `docs/database/DATABASE_DESIGN.md § Types and integrity`.
- Scope: Category and Season entities and a reversible migration. Seed data and later phases remain outstanding.
- Contract/schema: `1795980000000-CreateCategoriesAndSeasons.ts`; Swagger and database documentation remain unchanged at the user's direction.
- Verification: `npm.cmd run build` passed. `npm.cmd run test:migrations` passed 9 configuration tests and skipped 5 database tests. `npm.cmd run db:test:migration:run` failed because DB_HOST, DB_USERNAME, DB_PASSWORD and DB_DATABASE are not configured. Revert, reapply, drift and schema assertions were not run.
- Follow-up: PostgreSQL was running and `mouna_test` was available. `npm.cmd run db:test:migration:run`, `npm.cmd run db:test:migration:check`, `npx.cmd cross-env NODE_ENV=test node --import tsx ./node_modules/typeorm/cli.js migration:revert -d src/database/data-source.ts`, and subsequent run and check passed. Transactional SQL assertions passed for category name uniqueness, season date ordering, and absence of a season status column.
- `npm.cmd run test:migrations` with `MONAT_REQUIRE_DB=1` initially failed with 13 passed and one failure in `passes create and generate arguments through npm scripts`. The Windows test helper passed a path containing spaces without shell quoting. After correcting it, the same command passed all 14 tests, including database-backed tests.
- Remaining: seed data, domain, HTTP and feature tests. The admin season pagination contract discrepancy remains unresolved in Swagger.

## 2026-11-27 — Architecture package

- Completed: inspection of the concept, ERD v2, endpoint list, OpenAPI contract, Nest scaffold, and the original `nestjs-universe` skill. The separate Claude audit file was not in the workspace. OpenAPI already records the earlier open-item ids.
- Completed: decisions approved for payment ordering, inventory, cancellation, subscription refunds, localization, permissions, ratings, delivery cadence, external boundaries, SYP, token lifetimes, and performance targets.
- Current task: architecture package only. Application implementation has not started.
- Next task: Phase 0 in the implementation plan, after this package is added to the repository.
- Blockers: payment vendor, SMS vendor, production file storage, CI host, and the open questions list.
- Decisions: see [ARCHITECTURE_DECISIONS.md](../architecture/ARCHITECTURE_DECISIONS.md).
- Tests executed: none. No feature is Verified.

## 2026-11-28 — Realtime and implementation guardrails

- Completed: accepted the narrow Socket.IO order-status-monitoring design in ADR-016 and documented its namespace, authorization, post-commit event, REST recovery, and one-instance deployment boundary.
- Completed: added conditional rules and NestJS guidance for pattern selection, realtime authorization, N+1 prevention, index evidence, parameterized queries, and cache restraint.
- Current task: design documentation only; no Socket.IO package, gateway, or feature implementation has been added.
- Next task: Phase 0 foundation, then Orders after its documented dependencies are available.
- Blockers: existing payment, SMS, storage, CI, and product open questions remain. Multi-instance Socket.IO deployment is deferred until a host requires it.
- Tests executed: none. This documentation change has no implemented feature to verify.

## 2026-11-28 — Arabic v2 spec synchronization

- Completed: synchronized the package with the Arabic v2 spec through ADRs 017–022.
- Completed: Arabic-only product surface; removed `Accept-Language`, the `*_en` columns, the English catalog, and `LOCALIZATION.md` (ADR-017).
- Completed: one review per delivered order and aggregate ratings from delivered orders (ADR-018).
- Completed: 26 function-level permissions in seven sections (ADR-019).
- Completed: order-first payment with `order_id`, the seven-status order set, removal of `awaiting_payment`, `rejected`, `shipped`, `in_transit`, and the order expiry job (ADR-020).
- Completed: seeded delivery reference data and the fixed nearest-date rule; removed holidays, slots, and shipping companies (ADR-021).
- Completed: pagination determinism, the unpaginated allow-list, and dashboard top-N caps (ADR-022).
- Updated: product, architecture, database, API, feature, engineering, and planning documents.
- Updated: `docs/api/swagger.yaml` to contract 3.0.0. Removed the delivery-admin, holiday, slot, shipping-company, and settings-write routes and schemas; replaced the per-item review route with `POST /orders/{orderId}/review`; removed `*_en` fields and `Accept-Language`; mapped all 52 admin operations to function keys.
- Checked: relative Markdown links (110 files, 0 broken). OpenAPI lint parsed the contract with no errors and 52 pre-existing warnings.
- Current task: documentation only. No application code and no test was added.
- Next task: Phase 0 foundation in the implementation plan.
- Blockers: payment vendor, SMS vendor, production storage, CI host, and Q1–Q16.
- Tests executed: none. No feature is Verified.

## 2026-11-29 - Migration architecture audit

- Completed: audited the TypeORM and PostgreSQL migration design, the DataSource, package scripts, CI scaffold, backup, testing, and environment documents.
- Completed: added ADR-023 (dedicated CLI DataSource and ESM tooling), ADR-024 (validation, locking, production execution, rollback), and ADR-025 (seeding and environment isolation).
- Completed: rewrote `docs/database/DATABASE_MIGRATIONS.md` with the DataSource contract, TypeScript and JavaScript loading, target commands, validation gates, drift check, rollback, test isolation, seeding, and the production workflow.
- Updated: `CI_CD.md`, `TESTING_STRATEGY.md`, `CODING_STANDARDS.md`, `CONFIGURATION_AND_ENVIRONMENT.md`, `BACKUP_AND_RECOVERY.md`, `DATABASE_DESIGN.md`, `IMPLEMENTATION_PLAN.md`, `AGENTS.md`, the database rule, the NestJS migration reference, and the pull-request template.
- Status: superseded by the implementation entry below. The audit was documentation only; no script or test was run during the audit.
- Tests executed: none during the audit. No command in `DATABASE_MIGRATIONS.md` was run during the audit.

## 2026-11-29 - Migration infrastructure implementation

- Completed: populated `src/database/database.config.ts` as the single shared source for app, CLI, and test options; filled `src/database/data-source.ts` with a default-exported standalone DataSource; created `src/database/migrations/`.
- Completed: wired `app.module.ts` to `createDataSourceOptions` through `ConfigService` and added `app.enableShutdownHooks()` to `main.ts`.
- Completed: added 11 npm scripts (create, generate, show, run, revert, check, three test scripts, two production scripts) and `test:migrations`.
- Completed: installed `tsx@4.23.15` (dev), `cross-env@10.1.0` and `dotenv@18.0.3` (runtime) via npm; lockfile synchronized via `npm ci --dry-run`.
- Completed: implemented 14 Vitest migration infrastructure tests with real PostgreSQL 18 on a disposable `mouna_test` database.
- Verified: `npm run build`, `npm run lint`, `npm test` (15 tests total), and `npm run test:migrations` (14 tests) exit 0.
- Verified: `typeorm-ts-node-esm` fails with missing `ts-node`; `node --import tsx ./node_modules/typeorm/cli.js` works with the locked `typeorm@1.1.3`.
- Current task: none. Migration infrastructure is implemented; no application migration or feature was added.
- Next task: choose CI provider and deployment host, then wire the gates and single-writer production job. Add the first real migration when a feature needs one.
- Blockers: CI provider and deployment host are still unselected, so the production migration job cannot be wired. Node 26 / PostgreSQL 19 verification is pending; local runtime was Node 22.14.0 / PostgreSQL 18.6.
- Tests executed: build, lint, full Vitest suite, migration suite, and individual CLI commands. No feature is Verified.
- CI fix: the in-process DataSource import test now sets synthetic `DB_*` values and restores the original environment, so `npm test` passes without a local `.env`. Dotenv notices are silenced. `.gitignore` now ignores all `.env.*` files except the two committed examples. DB-backed cases remain skippable unless `MONAT_REQUIRE_DB=1` is set.

## 2026-11-30 — Authentication: login throttle boundary

- Authority: `docs/features/authentication.md` §10; `docs/engineering/SECURITY.md` Abuse (5 requests per phone per 10 minutes); `@nestjs/throttler` 6.8 `ThrottlerStorageService` (`totalHits > limit`).
- Scope: Redis throttler storage blocks on the request after the limit. The 5th login stays under the limit; the 6th returns 429. Restored `AuthService.logout` to `(dto, authenticatedUserId)` so the controller user id is the ownership check. No contract or schema change.
- Contract/schema: none.
- Verification: `npm test -- src/common/throttler-redis.storage.spec.ts` — 2 passed. `$env:AUTH_E2E_THROTTLE="1"; $env:NODE_ENV="test"; npm run test:e2e -- auth` — 19 passed.
- Remaining: Authentication stays Not Started in `IMPLEMENTATION_STATUS.md` because the SMS vendor is still unresolved.

## 2026-11-29 — Delivery availability HTTP (Stage 6 step 3)

- Sources: `delivery-settings.md`, ADR-021, `swagger.yaml` `GET /delivery/availability`.
- Implemented: public `GET /api/v1/delivery/availability`, query DTO, service loading `DeliveryPeriod` / `DeliverySetting`, pure calculator call.
- Limitation: `product_ids` validated only; `maxLeadTimeDays` fixed at 0 until Catalog (Q22).
- Tests executed: `npx vitest run src/modules/delivery` — 31 passed (6 files). `npm run build` — exit 0. E2E not run in this step.

## 2026-11-29 — Delivery availability E2E (Stage 6 step 4)

- Added `test/delivery-availability.e2e-spec.ts` (9 cases). Database gate: `NODE_ENV=test`, `DB_DATABASE=mouna_test`.
- Setup: `applyReferenceSeed` only; no TRUNCATE. Relies on applied migrations for `delivery_settings` singleton.
- Tests executed: `npx vitest run --config ./vitest.config.e2e.ts test/delivery-availability.e2e-spec.ts` — 9 passed. `npm run build` — exit 0.

## 2026-11-29 — Delivery availability documentation & review (Stage 6 step 5)

- Reviewed calculator, window resolver, HTTP layer, and tests against ADR-021 and approved window/timezone rules.
- Updated `delivery-settings.md`, `IMPLEMENTATION_STATUS.md`, and Q22. Feature **Implemented**, not **Verified**, until product lead time integration.
- Documented contract note: `swagger.yaml` operation description still cites product `lead_time_days`; runtime uses `maxLeadTimeDays = 0` (no Swagger change in Stage 6).
- Tests executed (step 5 re-run): `npx vitest run src/modules/delivery` — 31 passed; `npx vitest run --config ./vitest.config.e2e.ts test/delivery-availability.e2e-spec.ts` — 9 passed on `mouna_test`; `npm run build` — exit 0.

## 2026-11-30 — Products and boxes: schema and prepared admin operations

- Authority: `docs/features/products-and-boxes.md` §§5, 9–16; `docs/product/BUSINESS_LOGIC.md` § Catalog rules; `docs/api/swagger.yaml` § /admin/products and /admin/uploads/images.
- Scope: Product, image, box and item schema; product and box writes; transactional image metadata; six unregistered admin operations; unregistered image upload validation. Developer 1 guard/activity, shared storage and owning-module read adapters remain open.
- Contract/schema: Existing Swagger v3.0.0 unchanged. `1796001000000-CreateProductsAndBoxes` and forward fix `1796001000001-FixProductLeadTimeCheck`.
- Verification: `npm run build` passed; `npm run lint` passed with two existing SeedPermissions warnings; `npm test -- --maxWorkers=2` passed 31 tests and 2 TODO; `npm run test:e2e` passed 1 test after replacing the stale root-route test; `npm run api:lint` passed with 52 existing warnings. Fix migration apply, drift, revert, and reapply passed on `mouna_grandmas_test`.
- Remaining at initial implementation: G1, G2, G3, G4, G5, G9 and U7. Feature remains In Progress. Protected routes are not registered.
- Follow-up (2026-11-30): product saves now query `categories.allows_shipping` and require the selected voice row to be active and owned by the product grandma, inside the write transaction. The temporary reference port was removed. At that point shipping boxes with free-text contents were still rejected; the later follow-up below resolves U7 and changes this behavior.
- Product updates currently fail closed when price/stock or status change; the real permission context is pending G1. This is not a substitute for the two documented field permissions.
- Per user instruction, no tests were run for this follow-up. Earlier verification above predates it.
- Remaining at initial implementation: G1, G2, G3, G4, G5, G9, U7. G9 switches these local reads to owning-module interfaces after integration.

## 2026-11-30 — Products and boxes follow-up: storage and shipping

- Completed: added the shared `StorageModule` port and configured local filesystem and production S3 adapters. Local media is served beneath `/media`; persisted URLs use `MEDIA_DELIVERY_ORIGIN`. Production configuration now selects S3 and requires the bucket, region, and stable delivery URL.
- Completed: connected product image upload to the shared storage port. Upload validation still checks actual JPEG/PNG/WebP content and the 5 MiB cap before storage.
- Completed: applied the documented free-text box rule: descriptive text is eligible when the box category and shipping channel permit it; linked products must still each allow shipping.
- Clarified: a box selects one `VoiceMessage`; its stable recording and UUID-based QR URL are reused across units. No image/audio/QR copy is stored per box unit or order.
- Pending integration: G9 remains open because Category and Grandma owning modules/interfaces are not present on this branch. The direct transaction-scoped entity reads remain until those branches are integrated. Developer 1's route guard, permission context, and activity writer work also remains open.
- Documentation: updated the feature record, `DEV2-PENDING.md`, and implementation status. No Swagger or database contract changes were needed.
- Verification: `npm.cmd run build` passed; `npm.cmd run lint` passed with two existing warnings in `SeedPermissions`; `npm.cmd test -- --maxWorkers=2` passed (28 passed, 8 skipped, 2 TODO); `npm.cmd test -- test/products.integration.spec.ts --maxWorkers=1` passed (3 tests) against `mouna_test`; `npm.cmd run test:e2e` passed (1 test) with the test database environment; `git diff --check` passed. The local upload-through-storage path and adapter tests passed (5 tests). Three pending migrations were applied to `mouna_test` so the PostgreSQL integration spec could run. No migration changes were made in this follow-up.
- Status: implementation and available verification are complete. Feature remains In Progress pending Developer 1's security integration and G9 Category/Grandma owning-module interfaces.

## 2026-12-01 — Optional item reviews and seven-day window (ADR-029)

- Authority: user decision, ADR-029, reviews feature and updated Swagger.
- Scope: documentation/contract only; optional subset per delivered order with separate stars/comment per item, seven-day deadline from delivery, no grandma rating display.
- Contract/schema: item-review batch route, Review item/product references, item review/can_review and order review_deadline. Existing applied order-review migration remains immutable; conversion/backfill pending Q29.
- Permissions: confirmed MyProfile.permissions references PermissionKey; all 26 official keys remain present. Customer review ownership requires no new admin key.
- Verification: npm.cmd run api:lint -- docs/api/swagger.yaml --format=stylish passed with 49 warnings and no errors. Permission-key comparison found 26 unique official keys, no missing keys, and the correct MyProfile reference. git diff --check passed. No application feature tests executed for this documentation change.
- Remaining: implement the forward migration, entity, ownership/deadline checks, response mapping and required tests. No feature marked Verified.

## 2026-12-02 — Dashboard and reports implementation

- Authority: Dashboard and reports feature files, Commission report business logic, role permissions, ADR-022, and Swagger contract.
- Scope: Added `ReportsModule` with dashboard and three read-only report endpoints, DTO whitelist validation, permission metadata, Damascus store-date calculations, SQL aggregates, pagination, and commission half-up rounding.
- Verification:
  - `npm.cmd run build` — passed.
  - `npm.cmd run lint` — passed, 0 errors.
  - `npm.cmd test -- test/reports --maxWorkers=1` — 7/7 passed.
  - `vitest e2e test/reports/reports.e2e-spec.ts on mouna_test` — 5/5 passed.
- Remaining: None; Dashboard and Reports are Verified.
