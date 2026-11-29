# ADR-024: Migration validation and production execution

**Status:** Accepted, 29 November 2026.

**Context:** TypeORM runs migrations in timestamp order and records the timestamp and name in the `migrations` table. It does not provide a cross-instance migration lock or a checksum of applied files. `migration:generate` can produce destructive SQL. The existing documents only said that migrations run before traffic.

**Decision:**

- Pull requests block on: immutable migration files, filename/timestamp/class checks, no duplicate timestamps or names, applying all migrations to an empty disposable PostgreSQL database, `migration:show`, `migration:generate --check` on that migrated database, and the relevant Vitest integration tests.
- `migration:generate --check` is the schema-drift gate. It is not proof of safety and does not cover data, triggers, functions, extensions, partial indexes, or custom SQL. Those need explicit SQL and tests.
- A migration file that exists on the base branch may not be modified or deleted. New migrations get a new timestamp; never renumber or reorder applied migrations.
- Production runs migrations once in a separate deployment job before new instances receive traffic. The application never calls `runMigrations`; `migrationsRun: false` in every environment.
- The deployment platform or CI concurrency group is the single-writer lock. Do not run migrations from multiple application instances. If manual runs are possible, the runner acquires `pg_advisory_lock` before `migration:run`; this is a lock, not a second migration engine.
- Before the job: take and verify a logical backup. After: `migration:show` shows no pending migration, then run a smoke check. On failure: stop, do not start the new application, and restore or fix forward with approval.
- Use expand-and-contract for breaking changes. Roll back the application first; roll the database back only with a prepared down migration and a verified backup.
- Destructive or locking migrations need manual approval, a lock-time review, and an explicit backup and restore note.
- Log the migration name, duration, and result. Never log credentials.

**Consequences:** CI/CD, backup, testing, and the pull-request template carry the gates; the implemented commands are `db:migration:show`, `db:migration:run`, `db:migration:check`, and their `db:test:*` variants. The 14-test infrastructure suite proves the CLI lifecycle on a disposable PostgreSQL database, but it does **not** simulate concurrent deploy jobs: the single-writer lock is a deployment responsibility, not a TypeORM feature and not implemented in code. No custom migration engine was added. The CI provider and deployment host remain unselected, so the production job is documented but not wired.
