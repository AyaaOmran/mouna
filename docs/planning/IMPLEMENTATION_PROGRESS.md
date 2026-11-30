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
