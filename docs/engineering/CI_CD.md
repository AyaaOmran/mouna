# CI/CD

The provider is not selected. This design is the pipeline contract. Do not add a GitHub Actions, GitLab CI, or other vendor file until an ADR names the provider. The scaffold `.github/workflows/ci.yml` is not adopted. It targets Node 24 and the Vitest script.

## Source control

- `main` is the integration branch.
- Work happens on short-lived branches.
- Merge through a pull request with a review.
- The existing scaffold mentions `develop`. This policy does not use it.

## CI stages

CI does not deploy.

1. Install with `npm ci` on Node.js 26 Active LTS.
2. Prettier check and oxlint.
3. OpenAPI validation (`npm run api:lint`).
4. TypeScript build.
5. Unit tests (`npm run test:cov`, using Vitest).
6. Integration and E2E tests (`npm run test:e2e`) against PostgreSQL 19 and Redis. The job fails if those services are not provided. The test database name ends in `_test` and `NODE_ENV=test`; the bootstrap fails otherwise.
7. `npm audit` at high severity or above.
8. Migration gates, against a disposable PostgreSQL 19 database:
   - Existing migration files are byte-identical to the base branch. A modified, deleted, renumbered, or reordered migration fails the job.
   - Filenames, timestamps, and class names are unique and ordered.
   - `npm run db:test:migration:show` reports the expected set.
   - `npm run db:test:migration:run` applies every migration to an empty database.
   - `npm run db:test:migration:check` (`migration:generate --check`) exits 0, proving that entity metadata matches the migrated schema.
   - `MONAT_REQUIRE_DB=1 npm run test:migrations` passes (the implemented 14-test infrastructure suite); missing DB configuration must fail this job, not skip the DB-backed cases.
   - Step 6 runs against a database built from this migration set, not a pre-migrated one.

The drift check cannot see triggers, functions, extensions, partial indexes, or hand-written SQL. A migration that adds them needs an explicit assertion. See [DATABASE_MIGRATIONS.md](../database/DATABASE_MIGRATIONS.md).

## CD stages

CD starts only after the host is chosen.

1. Build the native ESM output (NodeNext) and confirm the artifact contains `dist/database/data-source.js` and every compiled migration.
2. Take a logical backup and verify it can be read.
3. Acquire the single-writer lock: the platform's deployment concurrency group, or `pg_advisory_lock` for a manual run. Do not let two migration jobs overlap.
4. Run `migration:show`; the pending set must be exactly the migrations in this release.
5. Run migrations once, in a separate job before any new instance receives traffic. The application never runs migrations on boot. Log each name, duration, and result, never credentials.
6. Run `migration:show` again; nothing may remain pending.
7. Start the new version.
8. Smoke-check `/api/v1` health. A health route is not in the endpoint list. Add it only as an operational route under a later ADR, or probe an existing public `GET /settings/public` until then.
9. Keep the backup until real traffic has exercised the new version.
10. Roll back by redeploying the previous build. Roll the database backward only with a prepared down migration and a backup. Do not improvise a down migration during an incident.

A failed migration stops the deploy. Do not start the new application on a half-migrated schema.

## Environments

`development`, `test`, and `production` are the approved names already validated in the scaffold. Configuration rules are in [CONFIGURATION_AND_ENVIRONMENT.md](CONFIGURATION_AND_ENVIRONMENT.md). Secrets differ per environment. Test data is not production data.

## Release verification

A production release is not Verified in the feature table. Record the deployed commit and the smoke result in the progress log. Feature Verified means tests passed, not that production was deployed.
