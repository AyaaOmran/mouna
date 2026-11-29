# TypeORM

- PostgreSQL only. No Sequelize path.
- Integer primary keys. `uuid` on `VoiceMessage` only.
- Money is `numeric(10,2)`.
- Wrap multi-row writes that must succeed together in one transaction.
- Lock stock rows with `FOR UPDATE` in primary-key order.
- Pass the transaction manager into methods that continue the same unit of work.
- Relations use normal TypeORM types. CommonJS does not require a `Relation<T>` wrapper.

## Migrations

- `synchronize` is false everywhere. New schema goes in a migration. See `docs/database/DATABASE_MIGRATIONS.md`.
- The CLI DataSource is `src/database/data-source.ts`. The app configures TypeORM in `AppModule`. Both read `src/database/database.config.ts`; do not keep two copies of host, port, SSL, pool, or logging options.
- `data-source.ts` sets `synchronize: false`, `migrationsRun: false`, `dropSchema: false`, and `migrationsTransactionMode: 'each'`.
- Entity and migration paths are explicit and use one extension. Pick `.ts` or `.js` from the running file with `import.meta.dirname` and `import.meta.filename`. Never use a `{.ts,.js}` brace glob; it loads both copies after a build.
- Development runs the CLI with `node --import tsx ./node_modules/typeorm/cli.js ...`. Production runs `node ./node_modules/typeorm/cli.js ... -d dist/database/data-source.js`. `ts-node` is not installed.
- A migration receives the `QueryRunner`. Use `queryRunner.manager`; do not inject the Nest `DataSource`.
- Write `up` and `down`. Review `migration:generate` output line by line; it can emit `DROP` statements.
- Do not edit an applied migration. Add a new one.
- `CREATE INDEX CONCURRENTLY` cannot run in a transaction. Set `transaction = false` on that migration and document it.
- Expand-and-contract for a breaking change: add nullable, deploy writers, backfill, constrain later.
- Seed split (ADR-025): permissions and singleton settings are data migrations; payment methods, zones, periods, and countries are an idempotent reference seed; sample data is a development-only seed.
- The application never calls `runMigrations`. Migrations run once in a deployment job before traffic.
