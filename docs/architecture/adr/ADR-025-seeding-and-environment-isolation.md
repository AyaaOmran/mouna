# ADR-025: Seeding and database environment isolation

**Status:** Accepted, 29 November 2026.

**Context:** `DATABASE_MIGRATIONS.md` allowed reference data in "a migration or a dedicated seed", which is ambiguous. Tests must not reach production, and schema migrations must not become a home for sample data or frequently changing business data.

**Decision:**

- Schema migrations contain DDL and required data transformations or backfills. They do not contain ordinary sample data.
- Security-critical singleton or reference rows are inserted by idempotent data migrations: the 26 `Permission` keys, the single `SystemSetting` row, and the single `DeliverySetting` row. They must exist before any application instance serves traffic.
- Mutable business reference data uses a dedicated idempotent reference seed run after migrations and before traffic: `PaymentMethod`, `DeliveryZone`, `DeliveryPeriod`, and `ShippingCountry`. Use stable natural keys and upserts; do not truncate. Fee and active-status changes do not require a schema migration.
- The three initial `Category` rows use a **standalone** category seed (`db:seed:categories`), not the reference seed. It inserts missing names with `ON CONFLICT (name) DO NOTHING` and does not overwrite admin edits.
- Development sample data uses a separate development seed. It never runs in production. Test fixtures are created per test; the reference seed is the only shared seed in tests.
- Environments are isolated: `mouna_dev`, `mouna_test`, staging, and production. Test commands require `NODE_ENV=test` and a database name ending `_test`; they fail otherwise. Test jobs never receive production credentials.
- Staging uses production runtime behavior with staging credentials and a staging database. It never points at production.
- `db:reset` and truncation are restricted to development and test. Production reset is not a script; it requires explicit approval, a backup, and a restore plan.
- Seeds are not run from application boot. They are explicit deployment or test steps.

**Consequences:** The `_test` guard is implemented in `database.config.ts` and verified by the migration suite: `NODE_ENV=test` with a non-`_test` database is refused before any connection is opened. `.env.test.example` documents the `DB_*` values for an isolated test database. Reference seed npm scripts (`db:seed:reference`, `db:test:seed:reference`, `db:seed:reference:prod`) and the standalone category seed scripts (`db:seed:categories`, `db:test:seed:categories`, `db:seed:categories:prod`) are wired in `package.json`. Development sample data seeding remains future work. Feature and database docs record seed execution and idempotency rules.
