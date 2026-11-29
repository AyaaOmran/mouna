# Implementation plan

Foundation comes before features that depend on it. Do not start a feature whose dependency is still Not Started. Status names are in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Phase 0 — Foundation

- Keep the scaffold on native ESM and Vitest. Confirm `package.json` uses `type: module`, TypeScript uses NodeNext, and relative imports use `.js` suffixes.
- Pin the versions in [TECH_STACK.md](../engineering/TECH_STACK.md) and re-check patches on that day.
- Extend configuration, the error filter, and the Arabic message catalog.
- **Done (29 November 2026):** Added the TypeORM migration setup — `database.config.ts`, a populated `data-source.ts`, `tsx@4.23.15`, eleven migration scripts, and the `src/database/migrations/` directory. `synchronize: false` and `migrationsRun: false` are enforced in the shared config. `app.enableShutdownHooks()` is wired.
- **Done (29 November 2026):** Proved the CLI on the TypeScript DataSource and the compiled JavaScript DataSource. The 14-test suite creates, runs, shows, and reverts a throwaway migration on a disposable PostgreSQL database, and checks the production DataSource path. No permanent application migration was added.
- Register Redis, BullMQ, and the throttler.
- Checkpoint: unit tests run on Vitest. The application boots with PostgreSQL and Redis. The migration CLI works from zero on a disposable database. No feature is Verified yet.

## Phase 1 — Identity and reference data

1. Migrations for users, permissions, OTP, refresh tokens, and settings.
2. Authentication.
3. Super Admin admin management and permission assignment, enough to create an admin.
4. Insert the `DeliverySetting` singleton by data migration, then seed delivery zones, periods, countries, and payment methods with the idempotent reference seed (ADR-025).
5. Categories, seasons, grandmas, products, boxes.

Checkpoint: an admin can create a shippable pantry product and a zone exists. Security tests for auth and permissions pass.

## Phase 2 — Orders and payments

1. Addresses.
2. Preview and order creation with stock locks.
3. Shipping, events, and gifts as part of the order transaction.
4. Payment port, fake adapter, webhook, refunds, subscription expiry.
5. Notifications inserted with status changes.
6. Reviews.

Checkpoint: concurrency tests and webhook tests in the testing strategy pass. Performance timing for order creation is recorded. It is not a pass unless the measurement was run.

## Phase 3 — Subscriptions and reporting

1. Plans, subscribe, activation rows, reminders, cancellation refund.
2. Dashboard and reports.
3. Customer admin reads.

Checkpoint: subscription date tests and dues fixture test pass.

## Phase 4 — Hardening

- Migration on an empty database, then the drift check against the migrated schema.
- Rehearse the production migration workflow: backup, single-writer lock, run, `migration:show`, smoke check.
- Arabic catalog sweep.
- Dependency audit.
- Backup and restore procedure written down. The restore drill waits for a host.

## Definition of done

See [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md). Update the feature file, status, progress log, and any contract or schema doc the feature changed.

## Checkpoints by criterion

| Criterion | Checkpoint |
|---|---|
| API | Contract deltas covered by supertest |
| Architecture | Module ownership review on the pull request |
| Performance | Timed catalog read and order create |
| Jobs | Subscription expiry, reminder, and OTP tests |
| Database | Migration applies. Constraint tests for refund and stock |
| Security | Auth, IDOR, webhook signature, throttling |
| Testing | Required tests executed |
| CI | Pipeline stages described in CI_CD run once a provider exists |
