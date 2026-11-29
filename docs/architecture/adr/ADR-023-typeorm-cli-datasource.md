# ADR-023: Dedicated TypeORM CLI DataSource and ESM migration tooling

**Status:** Accepted, 29 November 2026. Implemented and verified 29 November 2026.

**Context:** The Nest application configures TypeORM in `AppModule`, but the TypeORM CLI needs a standalone DataSource. `src/database/data-source.ts` was empty and `package.json` had no migration scripts. The project is native ESM with NodeNext, and the CLI must not load both a `.ts` and a `.js` copy of the same migration.

**Decision:**

- `src/database/database.config.ts` is the single environment-to-options source. It exports `databaseJoiSchema`, `validateDatabaseEnvironment`, `createDataSourceOptions`, and `createCliDataSourceOptions`. `AppModule` and the CLI DataSource use it; there is no second copy of host, port, SSL, pool, timeout, or logging rules.
- `src/database/data-source.ts` exports exactly one default `DataSource` for the CLI. It sets `synchronize: false`, `migrationsRun: false`, `dropSchema: false`, `migrationsTableName: 'migrations'`, `migrationsTransactionMode: 'each'`, and includes the entity and migration paths. A migration that must run outside a transaction, such as `CREATE INDEX CONCURRENTLY`, sets `transaction = false` on its class and documents why.
- Discovery derives the extension from `import.meta.filename` (`endsWith('.js') ? 'js' : 'ts'`) and uses `path.dirname(fileURLToPath(import.meta.url))`. Paths are explicit single-extension globs (`*.entity.ts` and `migrations/*.ts` in development; `*.entity.js` and `migrations/*.js` in production). No `{.ts,.js}` brace glob. One process cannot load both versions of a migration.
- `AppModule` calls `createDataSourceOptions` through `ConfigService`, adds `autoLoadEntities: true`, sets `synchronize: false` and `migrationsRun: false`, and has no migrations list. `main.ts` calls `app.enableShutdownHooks()` so the pool closes on shutdown.
- Development CLI uses `node --import tsx ./node_modules/typeorm/cli.js ...` with `tsx@4.23.15` as an exact dev dependency. `typeorm-ts-node-esm` and `ts-node` are not installed. This launcher was chosen after testing the locked `typeorm@1.1.3`: `typeorm-ts-node-esm` fails with `ERR_MODULE_NOT_FOUND: Cannot find package 'ts-node'`, while `node --import tsx` successfully loaded the DataSource and ran all six migration commands.
- Production CLI uses `node ./node_modules/typeorm/cli.js ... -d dist/database/data-source.js` with `NODE_ENV=production`. No TypeScript loader is in the production path.
- The CLI DataSource validates required database variables before constructing the pool. Missing or invalid values fail with a non-zero exit; there is no silent fallback to localhost. `NODE_ENV=production` requires `DB_SSL=true` and forbids a `_test` database name.
- SSL is enabled only by `DB_SSL`; production requires certificate verification. Credentials come from the environment or the deployment secret store, never the repository.

**Consequences:** Eleven migration npm scripts and one `test:migrations` script are wired in `package.json`. `cross-env@10.1.0` and `dotenv@18.0.3` support cross-platform test scripts and CLI env loading. Verified with `npm run build`, `npm run lint`, and 14 migration infrastructure tests on PostgreSQL. **Known limitation:** `tsx` does not apply the project tsconfig's legacy decorators to files inside dot-directories such as `.tmp/`; TypeORM entity fixtures must live under a normal directory (the tests use `test/temp/`). See [DATABASE_MIGRATIONS.md](../../database/DATABASE_MIGRATIONS.md) for the implemented commands.
