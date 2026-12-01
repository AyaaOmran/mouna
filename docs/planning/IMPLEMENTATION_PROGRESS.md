# Implementation progress

## 2026-12-01 — Addresses HTTP and transaction implementation

- Authority: `docs/features/addresses.md §§5-16`; ADR-015; `docs/database/DATABASE_DESIGN.md` address-book limit; Swagger `/me/addresses` contract v3.3.1.
- Scope: Implemented unpaginated active-address list/get/create/update/delete, DTO validation, owner 404 handling, active-zone 422 rejection, sixth-address 409, user-row pessimistic locking, one-default clearing, and direct order/subscription referenced-address replacement. Corrected `AccountController` to `/me` and `CustomersController` to `/admin/customers`; no admin routes or entity response leaks added.
- Contract/schema: `GET/POST /me/addresses`, `GET/PUT/DELETE /me/addresses/{addressId}`; no entity/schema change or migration.
- Shared docs: Updated address feature progress and implementation status. `ADDRESS_LIMIT_REACHED` remains the existing documented code and Arabic message.
- Verification: `npm run build` passed; `npm run lint` passed with warnings and no errors; `npm test` passed 244 tests with 10 skipped; `npm run api:lint` passed. `npm run test:e2e` with `NODE_ENV=test` and `MONAT_REQUIRE_DB=1` was attempted but the environment lacks a configured `*_test` database/required variables, so it could not verify the full HTTP suite.
- Remaining: Full authenticated PostgreSQL/HTTP suite and expanded address lifecycle integration coverage; feature remains In Progress, not Verified.

## 2026-12-01 — Stage 3 Orders batch 2 (customer cancel)

- **HTTP:** Authenticated `POST /api/v1/orders/:orderId/cancel` with optional `OptionalReasonRequest`, ownership `NOT_FOUND`, non-`pending` `INVALID_STATE_TRANSITION`, pessimistic order lock, idempotent stock release via `inventory_held` + `ProductsService.restoreStockForOrder`, `cancel_reason`, and `cancelled` `OrderStatusHistory`.
- **Sources:** `docs/features/orders.md`, `docs/product/BUSINESS_LOGIC.md` § inventory release, `docs/api/swagger.yaml` (`cancelMyOrder`), `docs/database/DATABASE_DESIGN.md` § stock transaction.
- **Tests (executed):** `npx vitest run src/modules/orders/orders-cancel.service.spec.ts` — **9/9 passed**.
- **Tests (not executed):** `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/orders-checkout.integration.spec.ts -t "cancels|rejects cancelling|concurrent cancellation"` — suite aborted: **A configured test database is required** (`DB_HOST` / credentials for `mouna_test` missing in this environment). PostgreSQL cancel/stock/concurrency behavior not verified here.
- **Out of scope this batch:** admin fulfillment, payments POST, webhooks, Socket.IO not started. Stage 3 list/detail and customer cancel implemented; feature not **Verified** (PostgreSQL integration/E2E pending).

## 2026-12-01 — Stage 3 Orders batch 1 (customer list and detail)

- **HTTP:** Authenticated `GET /api/v1/orders` and `GET /api/v1/orders/:orderId` with `customer_id` scoping, Swagger `status_group` filters, `OrderSummaryPage` / `Order` mapping, and foreign-order `NOT_FOUND`.
- **Sources:** `docs/features/orders.md`, `docs/api/swagger.yaml` (`listMyOrders`, `getMyOrder`, `OrderSummaryPage`), ADR-022 sort tie-breaker (`created_at DESC`, `id DESC`).
- **Tests (executed):** `npx vitest run src/modules/orders/orders-customer-read.service.spec.ts src/modules/orders/orders.service.spec.ts` — **11/11 passed**.
- **Out of scope this batch:** cancel, admin order routes, payments, Socket.IO. Stage 3 not complete.

## 2026-12-01 — Stage 2 Orders preview and create

- **HTTP:** Authenticated `POST /api/v1/orders/preview` and `POST /api/v1/orders` via `OrdersController` / `OrdersService` / `OrderCheckoutService`.
- **Catalog:** `ProductsService.loadForCheckoutPreview` (read-only; no pessimistic locks); checkout snapshots include `grandma_name`.
- **Delivery / payments:** `DeliveryReferenceService.findActiveDeliveryZone`, `findActiveShippingCountry`, `findDeliveryPeriod`; `PaymentMethodsService.findActiveById`.
- **Checkout:** Shared validation and ROUND_HALF_UP pricing; nearest delivery slot via `DeliveryAvailabilityService.getAvailabilityForMaxLeadTime`; create reserves stock in one transaction with initial `pending` history; `prepare_start_date` persisted as `null` (no approved formula).
- **Errors:** `PRICE_CHANGED` returns top-level `preview` (`HttpExceptionFilter` passthrough).
- **Tests (executed):** `npx vitest run src/modules/orders src/modules/catalog/products.service.checkout.spec.ts` — **24/24 passed**. `npm run build` — exit 0. `npm run lint` — exit 0 (warnings only).
- **Tests (not executed):** `test/orders-checkout.integration.spec.ts` — **2 skipped** (no `mouna_test` connection in this environment: missing `DB_HOST` / credentials). Order checkout E2E not run.

## 2026-12-01 — Stage 1.1 review findings closure

- **Catalog checkout:** `formatNumericQuantity` on stock persist; expanded `products.service.checkout.spec.ts` (line aggregation, `loadForCheckout` dedupe, invalid quantities, made-to-order restore skip, decimal persist).
- **Identity:** strengthened `addresses.service.spec.ts` (`deleted_at: IsNull()`, `NOT_FOUND` + Arabic message).
- **Delivery:** expanded `product-lead-time.resolver.spec.ts`; replaced stub E2E with persisted-product lead-time test in `test/delivery-availability.e2e-spec.ts`.
- **Docs:** `delivery-settings.md`, `OPEN_QUESTIONS.md` (Q22 wording), `MODULES.md` (Delivery → Catalog read).
- **Ambiguity (unchanged code):** `ProductLeadTimeResolver` does not filter by product `status` — no authoritative rule in `BUSINESS_LOGIC.md` / product feature docs. `products.stock` is unbounded PostgreSQL `numeric`, not `numeric(10,2)`; arithmetic uses max decimal places from operand strings (no `ROUND_HALF_UP` for stock).
- **Tests (executed):** `npx vitest run src/modules/catalog/products.service.checkout.spec.ts src/modules/identity/addresses/addresses.service.spec.ts src/modules/delivery/product-lead-time.resolver.spec.ts src/modules/delivery/delivery-availability.service.spec.ts src/modules/delivery/delivery-availability.calculator.spec.ts` — **54/54 passed**. `npm run build` — exit 0. `npm run lint` — exit 0 (warnings only).
- **Tests (not executed):** `npx vitest run --config ./vitest.config.e2e.ts test/delivery-availability.e2e-spec.ts` — suite failed to boot: missing `JWT_ACCESS_SECRET`, `REDIS_URL`, `SMS_PROVIDER` in the local test environment (`.env` / `.env.test` incomplete). Q22 **Verified** remains blocked.

## 2026-12-01 — Notifications HTTP and test implementation

- Added the Notifications module to `AppModule` and removed duplicate controller/provider registration.
- Completed `.js` relative imports, list ordering/filter behavior, page-overflow handling, idempotent mark-read behavior, ownership 404 handling, and manager-aware creation.
- Added Vitest service and controller validation coverage. Focused run passed 8/8 tests.
- Database-backed and full authenticated HTTP verification remain pending; feature remains not Verified.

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
