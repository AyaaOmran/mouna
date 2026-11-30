# Implementation progress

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
