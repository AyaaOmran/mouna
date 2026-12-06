# Testing Guide

Automated tests in this repository run with **Vitest** across native ESM test suites (`vitest.config.ts` and `vitest.config.e2e.ts`)[cite: 18, 19].

## Test Suites in `test/`
- **Database & Migration Suites (`test/database/migrations.spec.ts`, `test/*-database.integration.spec.ts`, `test/*-migration.integration.spec.ts`, `test/reference-seed-*.integration.spec.ts`):** Verify TypeORM migration CLI commands, drift checks, rollback/reapplication, constraints, and database behavior against PostgreSQL[cite: 14, 15, 19, 20].
- **Feature Integration Suites (`test/*.integration.spec.ts`):** Test multi-step workflows, transactions, stock/order/refund/admin-order flows, and catalog/seed integrations against PostgreSQL and Redis[cite: 14, 15, 19].
- **End-to-End & Socket Suites (`test/**/*.e2e-spec.ts`):** Exercise HTTP endpoints and Socket.IO gateways/events (such as orders and notifications sockets, account, addresses, checkout reference data, delivery availability, grandmas, products, and subscriptions)[cite: 14, 15, 19].
- **Helpers & Unit/DTO Specs (`test/helpers/`, `test/*.spec.ts`):** Test helpers alongside module unit and DTO specs (`chatbot.spec.ts`, `reviews.*.spec.ts`, `checkout-request.dto.spec.ts`)[cite: 14, 15, 19].

## Environment & `_test` Database Guard
1. Copy `.env.test.example` to `.env.test` and configure your test `DB_*` credentials and `REDIS_URL`.
2. When `NODE_ENV=test`, `.env.test` loads before `.env`, and `DB_DATABASE` **must end with `_test`** (for example, `mouna_test`); running tests against a non-`_test` database is blocked[cite: 15, 19].
3. Keep `synchronize: false` and `migrationsRun: false`, and do not truncate the `migrations` table or share mutable fixtures across tests[cite: 15, 19].
4. Set `MONAT_REQUIRE_DB=1` when you want database-backed tests to fail if DB configuration is missing instead of skipping[cite: 15, 19].

## Common Commands
Run from `project/` (with test env vars loaded when running DB-backed suites):

```bash
npm test                                    # unit & integration suites (vitest run)
npm run test:e2e                            # E2E suites (vitest run --config ./vitest.config.e2e.ts)
npm run test:cov                            # coverage report (vitest run --coverage)
npm run test:migrations                     # migration infrastructure suite
npm run db:test:migration:show              # show applied/pending migrations on test DB
npm run db:test:migration:run               # run pending migrations on test DB
npm run db:test:migration:check             # check schema drift on test DB
npm run db:test:seed:reference              # seed reference data on test DB
npm run db:test:seed:categories             # seed categories on test DB
```[cite: 11, 15, 19]

### Tip for Running Heavy Suites Locally
When running database integration or E2E suites locally and hitting lock contention or hook timeouts, pass `--maxWorkers=1` and ensure PostgreSQL and Redis are running[cite: 14, 18, 19].