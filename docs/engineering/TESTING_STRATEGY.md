# Testing strategy

Vitest is the only runner. Tests live beside the code as `*.spec.ts`. End-to-end tests live in `test/`. Keep `vitest.config.ts` for unit/integration tests and a dedicated `vitest.config.e2e.ts` for E2E tests. Import `describe`, `it`, `expect`, and `vi` explicitly from `vitest`; do not rely on globals. Use `vi.fn`, `vi.spyOn`, and `vi.mock` for test doubles.

## Layers

| Layer | Covers | Database |
|---|---|---|
| Unit | State decisions, fee math, availability rule, permission checks with a mocked repository | none |
| Integration | Transactions, locks, migrations, webhook idempotency, subscription expiry, pagination | PostgreSQL and Redis provided by the environment |
| E2E | Register and login, regular checkout, shipping pay then confirm, subscription activation, review, permission denial | same |

Do not require Docker. The Vitest scripts are `test: "vitest run"`, `test:watch: "vitest"`, `test:cov: "vitest run --coverage"`, `test:e2e: "vitest run --config ./vitest.config.e2e.ts"`, and `test:migrations: "cross-env NODE_ENV=test vitest run test/database/migrations.spec.ts"`. Integration tests read the same `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, and `DB_DATABASE` variables as the application, plus `REDIS_URL`. A job that must have a database sets `MONAT_REQUIRE_DB=1`; without it, DB-backed cases report as skipped instead of failing an environment without PostgreSQL. Config-only cases always run.

The shared config refuses to load unless `NODE_ENV=test` databases end in `_test`. This is a guard, not a convention. A test job never receives production credentials. Copy `.env.test.example` to `.env.test` for local test runs; `NODE_ENV=test` causes `.env.test` to load before `.env`.

## Migrations in tests

- `test/database/migrations.spec.ts` is the implemented migration infrastructure suite (14 tests). Run it with `npm run test:migrations`. Config and DataSource tests run everywhere; the five CLI/execution cases need a disposable `_test` PostgreSQL database and skip when its `DB_*` values are absent. Set `MONAT_REQUIRE_DB=1` in a job that provides PostgreSQL so missing configuration fails the job.
- The suite exercises the real CLI: `migration:show`, `migration:create`, `migration:generate`, `migration:run`, `migration:revert`, and `migration:generate --check`. Temporary fixtures live in `test/temp/` (gitignored) and are removed after each test. **TypeORM entity fixtures must not live in dot-directories such as `.tmp/`** — `tsx` does not apply the project tsconfig's legacy decorators there.
- The migration run must succeed from zero; a suite that only works on an already-migrated database does not prove the migration set.
- A migration that changes data needs a test that seeds the pre-migration shape, runs the migration, and asserts the result.
- `migration:generate ... --check` is a CI gate. The suite asserts it exits 1 without writing a file when a temporary entity has no matching table. It does not replace a test for triggers, functions, extensions, partial indexes, or hand-written SQL.
- The suite also asserts `synchronize: false`, `migrationsRun: false`, single-extension globs, the compiled production DataSource path, and that a non-`_test` database is refused in test mode.
- Truncate application tables between tests. Do not truncate `migrations`.

## Required cases before Verified

Each feature file lists its own cases. The payment and order features additionally require:

- Two concurrent checkouts of the last unit. One succeeds; the other returns `409` with `OUT_OF_STOCK` after validation had passed (reservation under lock). Checkout validation with insufficient stock before reservation returns `422 ORDER_VALIDATION_FAILED` with `details[].code = OUT_OF_STOCK`.
- Webhook replay does not double-confirm.
- A late webhook after cancellation does not reopen the order.
- Customer A cannot read customer B's order.
- Admin without `orders.view` receives 403.
- Arabic error message for one validation failure, with the stable code and status.
- Pagination: `page`/`limit` bounds return 422; `page > total_pages` returns `data: []`; the sort is stable across pages.
- Delivery availability: a date before the lead-time floor or a period inside the preparation minimum is not returned.
- Review: undelivered and duplicate orders are rejected; rating bounds; aggregates change after commit.
- Address-book limit: fifth active address succeeds; sixth returns `409 ADDRESS_LIMIT_REACHED`; soft-deleted historical rows are excluded; concurrent create requests never produce more than five active rows.
- Socket.IO order monitoring: an unauthenticated or unauthorized subscription receives no order event; an authorized room receives an event only after the status transaction commits; a reconnecting client restores state through REST.

## Data

Permissions and the singleton settings rows come from data migrations (ADR-025). Mutable reference data comes from the idempotent reference seed. Each test creates its own grandma, product, and user. Do not add sample data to a schema migration or share mutable fixtures between tests.

## Definition of done

A feature is Implemented when the code and docs match and the required tests exist. It is Verified only after those tests were executed in this environment and the progress log records the command and the result. A written test that was not run is not Verified.

## Contract

Supertest checks status, envelope, and the fields the feature claims to implement. It does not restate the entire OpenAPI file in one suite. When a delta exists, the test asserts the delta, not the old OpenAPI behavior.

## Regression

A bug fix adds a test that failed before the fix. Do not weaken an assertion to make a run pass.
