# Database migrations

TypeORM migrations are the only way the schema changes. `synchronize` is false in every environment, including tests. The application never runs migrations on boot.

## Current state (updated 30 November 2026)

Migration **infrastructure** is implemented and verified (29 November 2026). **Feature schema** forward migrations exist under `src/database/migrations/` and are applied on disposable test databases such as `mouna_test` during development and integration tests; production has not received an application deploy that runs them. The architecture is fixed by [ADR-023](../architecture/adr/ADR-023-typeorm-cli-datasource.md), [ADR-024](../architecture/adr/ADR-024-migration-validation-and-deployment.md), and [ADR-025](../architecture/adr/ADR-025-seeding-and-environment-isolation.md).

| Item | State |
|---|---|
| `synchronize: false` in shared config | Implemented |
| `src/database/database.config.ts` | Implemented — shared by app and CLI |
| `app.enableShutdownHooks()` in `main.ts` | Implemented |
| `src/database/data-source.ts` | Implemented — default-exported DataSource |
| Migration scripts in `package.json` | Implemented (11 scripts) |
| `src/database/migrations/` | **19** timestamped forward migrations (identity through reviews; includes orders, subscriptions, payments, and catalog clusters). No `.gitkeep`-only empty directory. |
| `tsx` dev dependency | Installed (`4.23.15`, exact) |
| Migration Vitest tests | Implemented (14 tests; 9 config-only, 5 with real PostgreSQL) |
| CI migration or drift stage | Documented, not wired (CI provider unselected) |

**No migration has been applied to a production database.** Integration and migration-infrastructure tests use a disposable `mouna_test` PostgreSQL database. After a full `db:test:migration:run`, `migration:show` lists **19** applied migrations on that database (see `IMPLEMENTATION_PROGRESS.md` for verification dates).

## Rules

- One migration per logical schema change. Name it with the generated timestamp and a verb: `1732700000000-CreateIdentityTables`.
- A migration that exists on the base branch is immutable. Never edit, delete, renumber, or reorder it. Fix forward with a new migration.
- Migrations run once, before the new application version serves traffic.
- Expand-and-contract for any change old code still reads: add a nullable column, deploy writers, backfill, then add the constraint in a later migration.
- Destructive drops need a verified backup and explicit approval.
- Seed data is split between data migrations and seeds. See [Seeding](#seeding).
- Do not build a custom migration runner. Use the TypeORM CLI.

## DataSource architecture

One configuration module is the single source of truth: `src/database/database.config.ts`.

Exports:

- `databaseJoiSchema` — Joi validation for all `DB_*` variables plus `NODE_ENV`. Used by both `AppModule` (`ConfigModule.forRoot`) and the standalone CLI config loader.
- `validateDatabaseEnvironment(read?)` — loads `.env` (or `.env.test` then `.env` in test mode) via `dotenv`, validates with Joi, and enforces environment guards.
- `createDataSourceOptions(read?, includeMigrations?)` — builds `DataSourceOptions` with a single set of host, port, SSL, pool, timeout, and logging rules.
- `createCliDataSourceOptions(overrides?)` — calls `createDataSourceOptions(undefined, true)` for the CLI.

`src/database/data-source.ts` is standalone. It imports only the shared config and `typeorm`, exports exactly one default `DataSource`, and does not import `AppModule`:

```ts
import { DataSource } from 'typeorm';
import { createCliDataSourceOptions } from './database.config.js';

const dataSource = new DataSource(createCliDataSourceOptions());
export default dataSource;
```

`src/app.module.ts` calls `createDataSourceOptions` through `ConfigService`, adds `autoLoadEntities: true`, and sets no migrations list. `main.ts` calls `app.enableShutdownHooks()` so the pool closes on shutdown.

Shared options include:

| Option | Value |
|---|---|
| `type` | `postgres` |
| `synchronize` | `false` |
| `migrationsRun` | `false` |
| `dropSchema` | `false` |
| `migrationsTableName` | `migrations` |
| `migrationsTransactionMode` | `each` |
| `connectTimeoutMS` | `DB_CONNECTION_TIMEOUT_MS` (default `10000`) |
| `extra.max` | `DB_POOL_MAX` (default `10`) |
| `extra.idleTimeoutMillis` | `DB_POOL_IDLE_TIMEOUT_MS` (default `30000`) |
| `extra.connectionTimeoutMillis` | `DB_CONNECTION_TIMEOUT_MS` |
| `ssl` | `false` unless `DB_SSL=true`; uses `DB_SSL_CA` and `DB_SSL_REJECT_UNAUTHORIZED` when enabled |
| `logging` | `true` in development; `false` in test, staging, and production |

The CLI validates required variables before opening the pool. A missing or invalid value exits non-zero. There is no fallback to `localhost`.

`migrationsTransactionMode: 'each'` makes one failed migration roll back alone. It does **not** make the whole release atomic. A migration that must run outside a transaction, such as `CREATE INDEX CONCURRENTLY`, declares `transaction = false` on its class and documents why.

## TypeScript and JavaScript loading

The project is native ESM with NodeNext. One process must not load both a `.ts` and a `.js` copy of the same migration.

`discoveryPaths()` in `database.config.ts` derives the extension from `import.meta.filename`:

```ts
const extension = import.meta.filename.endsWith('.js') ? 'js' : 'ts';
const databaseDirectory = path.dirname(fileURLToPath(import.meta.url));
const sourceRoot = path.resolve(databaseDirectory, '..');

entities:   [path.join(sourceRoot, '**', `*.entity.${extension}`)]
migrations: [path.join(databaseDirectory, 'migrations', `*.${extension}`)]
```

- Development loads `src/**/*.entity.ts` and `src/database/migrations/*.ts`.
- Production loads `dist/**/*.entity.js` and `dist/database/migrations/*.js`.
- No `{.ts,.js}` brace glob is used. Loading both copies after a build would make TypeORM report duplicate migrations.

### CLI execution strategy

The selected strategy is:

```text
node --import tsx ./node_modules/typeorm/cli.js <command> -d src/database/data-source.ts
```

Compatibility evidence, with the locked `typeorm@1.1.3`:

- `node --import tsx ./node_modules/typeorm/cli.js` loads the TypeScript DataSource successfully. `--check`, `migration:create`, `migration:generate`, `migration:run`, `migration:revert`, and `migration:show` all ran with exit codes matching their documented behavior.
- The official `typeorm-ts-node-esm` launcher fails with `ERR_MODULE_NOT_FOUND: Cannot find package 'ts-node'`. `ts-node` is not a dependency and is not installed.
- `tsx@4.23.15` declares `node >=18`. It resolves `tsconfig.json` from the project root and honors `experimentalDecorators` for files under `src/` and `test/`.
- **Known tsx behavior:** files inside dot-directories such as `.tmp/` are not matched by the project tsconfig for decorator transformation. TypeORM entity fixtures must live under a normal directory such as `test/temp/`, or they will be compiled with standard decorators and fail with `Cannot read properties of undefined (reading 'constructor')`. The migration tests use `test/temp/`, which is gitignored.
- Production uses plain `node ./node_modules/typeorm/cli.js` against `dist/database/data-source.js`. No TypeScript loader is present in the production path.

## Implemented commands

Run from the repository root. Development scripts require the `DB_*` variables to be set (copy `.env.example` to `.env` and fill in the password). Test scripts read `.env.test` (copy `.env.test.example`) and require a `_test` database name.

### Development

| npm script | Command |
|---|---|
| `npm run db:migration:create -- src/database/migrations/AddThing` | Create an empty timestamped migration file |
| `npm run db:migration:generate -- src/database/migrations/AddThing` | Diff entities against the database and write a migration |
| `npm run db:migration:show` | List applied (`[X]`) and pending (`[ ]`) migrations |
| `npm run db:migration:run` | Apply all pending migrations |
| `npm run db:migration:revert` | Revert the most recent migration |
| `npm run db:migration:check` | Run `migration:generate --check`; exit 0 when no drift, 1 when drift exists |

### Test (isolated PostgreSQL)

| npm script | Purpose |
|---|---|
| `npm run test:migrations` | Run the Vitest migration suite with `NODE_ENV=test` |
| `npm run db:test:migration:show` | Show migration state on the test database |
| `npm run db:test:migration:run` | Apply migrations to the test database |
| `npm run db:test:migration:check` | Drift check against the test database |

All test scripts use `cross-env NODE_ENV=test` so they work on Windows 11 and Linux CI.

### Production

| npm script | Command |
|---|---|
| `npm run db:migration:show:prod` | `cross-env NODE_ENV=production node ./node_modules/typeorm/cli.js migration:show -d dist/database/data-source.js` |
| `npm run db:migration:run:prod` | Same, with `migration:run` |

**Run `npm run build` before any production script.** The production DataSource is `dist/database/data-source.js`; it does not exist until the build succeeds. `NODE_ENV=production` additionally requires `DB_SSL=true` and forbids a `_test` database name.

### CLI argument passing

Scripts that take a path (`db:migration:create`, `db:migration:generate`) forward arguments after `--`:

```text
npm run db:migration:create -- src/database/migrations/AddThing
npm run db:migration:generate -- src/database/migrations/AddThing
```

`migration:create` writes an empty `up`/`down`. Hand-write the SQL. `migration:generate` diffs entities against the database and must be reviewed line by line; it can emit `DROP` statements.

## Validation gates

A pull request that touches `src/database/` or an entity must pass all of these before merge:

1. Every migration file is new relative to the base branch. Existing files are byte-identical.
2. Filenames are `<unix-ms>-<Verb><Noun>.ts`. The exported class is `<Verb><Noun><unix-ms>`, using the same timestamp. Timestamps increase; there are no duplicate timestamps or names. TypeORM does not reject an older timestamp on its own, so CI enforces this.
3. `migration:show` lists the expected applied and pending set on the CI database.
4. All migrations apply to an empty PostgreSQL database, then `migration:generate ... --check` exits 0.
5. The relevant Vitest integration tests pass against the migrated database.
6. A destructive or locking migration has a reviewer, a lock-time note, and a backup note.

The drift check proves that entity metadata matches the migrated schema. It does **not** prove data correctness, and it does not see triggers, functions, extensions, partial indexes, or hand-written SQL. Those need an explicit test or a schema assertion.

## Migration tests

`test/database/migrations.spec.ts` covers the infrastructure with 14 tests. Nine config-only tests run in any environment; five DB-backed tests require a disposable `_test` PostgreSQL database and are skipped when its `DB_*` values are absent.

- **Config validation (always run):** required `DB_*` variables, `_test` suffix guard, production SSL guard, disabled `synchronize`/`migrationsRun`/`dropSchema`, `migrationsTransactionMode: 'each'`, single-extension globs with no brace patterns, dev-only logging.
- **DataSource (always run):** default export is the only export; the in-process import sets synthetic `DB_*` values, so it does not depend on a local `.env`; it does not connect.
- **Compiled production DataSource (always run):** `dist/database/data-source.js` resolves with `*.js` migration globs and SSL options; production without `DB_SSL=true` fails before connecting.
- **CLI commands (db-backed):** `migration:show` via the npm script; argument forwarding for `migration:create`; `migration:generate` exit code 1 when there are no changes.
- **Execution lifecycle (db-backed):** apply a temporary migration, verify the record (`[X]`), re-run with no pending migrations, revert, verify table removal, reapply.
- **Drift (db-backed):** a temporary entity with no matching table causes `--check` to exit 1 without writing a file.
- **Isolation (db-backed):** `NODE_ENV=test` with a non-`_test` database name is refused.

Set `MONAT_REQUIRE_DB=1` in CI jobs that provide PostgreSQL so missing database configuration fails instead of silently skipping the DB-backed cases. All temporary fixtures live under `test/temp/` and are removed after each test. No permanent application migration exists solely for testing.

## Lock time and destructive changes

- Review every migration for table rewrites and long locks before merge.
- Prefer `CREATE INDEX CONCURRENTLY` on a large table. It cannot run inside a transaction, so set `transaction = false` on that migration. If it fails, the index may be left `INVALID`; drop it and retry with a different name.
- Adding a `NOT NULL` column to a populated table needs a default or a backfill plus a later constraint.
- `DROP COLUMN`, `DROP TABLE`, type narrowing, and renames that break old code are expand-and-contract, not a single step.
- The v1 tables start empty, so the first migration set can build indexes inside the normal transaction.

## Rollback

- The first response to a bad release is to redeploy the previous application build. Do not revert the database while new code is running.
- A down migration is written when the migration is written, reviewed with it, and tested on a disposable database.
- `migration:revert` reverts one migration at a time. Never run it in production without a verified backup and approval.
- If a migration fails midway, the deploy stops. Do not start the new application on a half-migrated schema. Restore the backup or fix forward with a reviewed migration.
- Do not improvise a down migration during an incident.

## Environments and test isolation

- Databases are `mouna_dev`, `mouna_test`, staging, and production. They are separate instances or separate databases with separate credentials.
- `NODE_ENV=test` loads `.env.test` before `.env`, and `DB_DATABASE` must end with `_test`. A non-`_test` name fails with `Refusing to run tests: DB_DATABASE must end with _test in the test environment`.
- `NODE_ENV=production` requires `DB_SSL=true` and rejects a `_test` database name.
- Test jobs never receive production credentials. Production scripts can never select `src/database/data-source.ts`.
- Development may reset its own database. A future `db:reset` script is development and test only; it must not exist in a production image.
- Staging uses production runtime behavior and staging credentials. It never points at production.
- The migration job runs with a dedicated deployment role, not the runtime application role.

## Seeding

There are three distinct kinds of data. Do not merge them.

| Kind | Contents | When | Idempotent |
|---|---|---|---|
| Data migration | 26 `Permission` keys, the single `SystemSetting` row, the single `DeliverySetting` row | With the schema migration, before traffic | Yes |
| Reference seed | `PaymentMethod`, `DeliveryZone`, `DeliveryPeriod`, `ShippingCountry` | After migrations, before traffic | Yes, upsert by stable natural key |
| Category seed | `طبخات`, `مونة`, `صناديق` with documented `status` and `allows_shipping` | After migrations, before traffic; separate from reference seed | Yes, insert missing names only (`ON CONFLICT (name) DO NOTHING`) |
| Development seed | Sample grandmas, products, orders | Development only | Yes |

- Schema migrations contain DDL and required data transformations or backfills. They do not contain sample data.
- The permission and singleton setting rows are security-critical. They must exist before any instance serves traffic, so they belong to a data migration.
- Mutable reference data uses a dedicated idempotent seed. Fee and active-status changes do not require a schema migration. Upsert by natural key; never truncate.
- The development seed never runs in production. Test fixtures are created per test; the reference seed is the only shared seed in tests.

The Arabic catalog development seed runs with `npm run db:seed:arabic:dev` and is restricted to `NODE_ENV=development` and database `mouna_dev`. Apply migrations and run `npm run db:seed:categories` first. The seed adds marked Arabic demo data for a Grandma, recipe, season, products, a box and a subscription plan in one transaction. Re-running it preserves existing rows. It identifies demo rows by their marked names, so renaming demo rows can cause a new demo row to be inserted on a later run. Prices and descriptions are illustrative.
- Seeds are explicit steps. They do not run from application boot.

### Category seed scripts

The category seed is **not** merged into `applyReferenceSeed` or `run-reference-seed`. Run it explicitly when the three initial category rows are required.

| Script | Environment |
|---|---|
| `npm run db:seed:categories` | Development (`.env`) |
| `npm run db:test:seed:categories` | Test (`NODE_ENV=test`, loads `.env.test`, requires `DB_DATABASE` ending in `_test`) |
| `npm run db:seed:categories:prod` | Production (`NODE_ENV=production`, compiled `dist/database/seeds/seed-categories.js`) |

Idempotency: each run inserts only missing category names. Existing rows keep their admin-edited `status` and `allows_shipping`. The seed never truncates `categories`. If an initial category is renamed, rerunning the seed can insert the original Arabic name again because there is no stable key beyond the mutable `name` column (see Q7).

## Production workflow

1. Build and test the release commit. Confirm the image or artifact contains `dist/database/data-source.js` and every compiled migration.
2. Take a logical backup and verify it can be read. See [BACKUP_AND_RECOVERY.md](../engineering/BACKUP_AND_RECOVERY.md).
3. Acquire the single-writer lock. The deployment platform's concurrency group is the primary lock. If a manual run is possible, hold `pg_advisory_lock` for the session before `migration:run`.
4. Run `npm run db:migration:show:prod`. Confirm the pending set is exactly the migrations in this release.
5. Run `npm run db:migration:run:prod` once. Log each migration name, duration, and result. Never log credentials.
6. Run `npm run db:migration:show:prod` again. No migration may remain pending.
7. Start the new application version and run the smoke check.
8. Keep the backup until real traffic has exercised the new version.

The application never calls `runMigrations`. Do not run migrations from every instance, and do not let two deploy jobs overlap. TypeORM does not provide a cross-instance migration lock; the single-writer requirement is enforced by the deployment job, not by a library.

## Failure handling

- Migration fails: stop the deploy, keep the old version, inspect the error, and restore or fix forward.
- Migration succeeds but the app fails: roll back the application first. Revert the database only with a prepared down migration and a verified backup.
- Drift check fails: a migration is missing or an entity changed without one. Add the migration; do not edit an applied one.
- Do not mark the release Verified until the smoke check passes.

## Related documents

- [DATABASE_DESIGN.md](DATABASE_DESIGN.md) for schema deltas and seed rows.
- [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md) for migration and integration tests.
- [CI_CD.md](../engineering/CI_CD.md) for pipeline stages.
- [BACKUP_AND_RECOVERY.md](../engineering/BACKUP_AND_RECOVERY.md) for backup and restore.
- [CONFIGURATION_AND_ENVIRONMENT.md](../engineering/CONFIGURATION_AND_ENVIRONMENT.md) for database variables.
