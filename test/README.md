# Testing Guide

Automated tests in this repository run with **Vitest** across native ESM test suites (`vitest.config.ts` and `vitest.config.e2e.ts`)[cite: 18, 26].

## Test Suites in `test/`
- **Database & Migration Suites (`test/database/migrations.spec.ts`, `test/*-database.integration.spec.ts`, `test/*-migration.integration.spec.ts`, `test/reference-seed-*.integration.spec.ts`):** Verify TypeORM migration CLI commands, drift checks, migration rollback/reapplication, constraints, and reference/identity/order/payment/subscription/review database behavior against PostgreSQL[cite: 13, 14, 15, 26].
- **Feature Integration Suites (`test/*.integration.spec.ts`):** Test multi-step workflows, transactions, stock/order/refund/admin-order flows, and catalog/seed integrations against PostgreSQL and Redis[cite: 13, 14, 15, 26].
- **End-to-End & Socket Suites (`test/**/*.e2e-spec.ts`):** Exercise HTTP endpoints and Socket.IO gateways/events (such as orders and notifications sockets, account, addresses, checkout reference data, delivery availability, grandmas, and products)[cite: 13, 14, 15, 26].
- **Helpers & Unit/DTO Specs (`test/helpers/`, `test/*.spec.ts`):** Shared test utilities alongside module unit and DTO tests[cite: 14, 15, 18, 26].

## Environment & Test Database Guard
1. Create `.env.test` (based on `.env.test.example` if present) with your test `DB_*` variables and `REDIS_URL`[cite: 26, 31].
2. In test mode (`NODE_ENV=test`), `.env.test` loads before `.env`, and `DB_DATABASE` **must end with `_test`** (for example, `mouna_test`); running tests against a non-`_test` database name is blocked[cite: 26, 31].
3. Keep `synchronize: false` and `migrationsRun: false`, and do not truncate the `migrations` table or share mutable test fixtures across suites[cite: 26, 31].
4. Set `MONAT_REQUIRE_DB=1` when you want database-backed tests to fail if DB configuration is missing rather than skipping[cite: 26].

## Common Commands
- `npm test` — run unit and integration suites via Vitest (`vitest run`)[cite: 21, 26]
- `npm run test:e2e` — run E2E suites (`vitest run --config ./vitest.config.e2e.ts`)[cite: 21, 26]
- `npm run test:cov` — run tests with coverage (`vitest run --coverage`)[cite: 21, 26]
- `npm run test:migrations` — run migration infrastructure tests (`cross-env NODE_ENV=test vitest run test/database/migrations.spec.ts`)[cite: 21, 26]
- `npm run db:test:migration:show` / `npm run db:test:migration:run` / `npm run db:test:migration:check` — inspect, apply, and drift-check migrations on the test database[cite: 21]

### Tip for Running Heavy Suites Locally
When running database integration or E2E suites locally and hitting lock contention or hook timeouts, pass `--maxWorkers=1` and ensure PostgreSQL and Redis are running[cite: 18, 26].