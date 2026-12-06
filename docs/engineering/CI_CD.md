# CI/CD

> Submission/overview docs for this pipeline: [`ci-cd/README.md`](../../ci-cd/README.md).

GitHub Actions is the CI provider. The pipeline contract is `.github/workflows/ci.yml`, recorded in [ADR-026: GitHub Actions CI](../architecture/adr/ADR-026-github-actions-ci.md).

## Triggers and hardening

The workflow runs for pushes to `main` or `develop`; pull requests targeting `main` or `develop`; and `workflow_dispatch`. The Deploy job runs only on push to `develop` or `workflow_dispatch` (see [`ci-cd/README.md`](../../ci-cd/README.md)).

- Repository permissions grant `contents: read`.
- Concurrency is grouped by workflow and ref; superseded runs are cancelled.
- Every job has a 15-minute timeout.
- Jobs use Node.js 24 with npm caching and install dependencies with `npm ci`.

## Environments

Node.js 24 is declared by `package.json`'s `engines` range `>=24 <25` and selected by `.nvmrc` value `24`.

## Jobs

### Build and Test

Runs on Ubuntu with PostgreSQL 18 and the `mouna_test` test database.

- Validates migration naming and immutability with `scripts/check-migration-immutability.sh`.
- Runs `npm run lint`.
- Runs `npm run api:lint`.
- Runs `npm run build`.
- Applies migrations with `npm run db:test:migration:run`.
- Runs `npm run db:test:migration:show` and fails if its output contains pending migrations.
- Runs `npm run db:test:migration:check` for the ADR-024 entity/schema drift gate.
- Runs `npm test`.

### E2E

Runs on Ubuntu with PostgreSQL 18 and Redis 7.

- Applies migrations with `npm run db:test:migration:run`.
- Seeds test reference data with `npm run db:test:seed:reference`.
- Seeds test categories with `npm run db:test:seed:categories`.
- Runs `npm run test:e2e`.

### Security

Runs on Ubuntu without Postgres or Redis.

- Runs `npm ci`.
- Runs `npm audit --audit-level=high --omit=dev`.

## Migration gates

The Build and Test job checks:

- Existing migration files remain byte-identical on pull requests to the target branch.
- Migration filenames use `<timestamp>-<Name>.ts`, export the matching class name, and have no duplicate timestamps or class names.
- Migrations apply through `npm run db:test:migration:run`.
- `npm run db:test:migration:show` reports no pending migrations.
- `npm run db:test:migration:check` exits successfully when entity metadata matches the migrated schema.

The application never runs migrations on boot. Migration and environment rules are in [DATABASE_MIGRATIONS.md](../database/DATABASE_MIGRATIONS.md).

## Dependency updates

Dependabot runs weekly for npm dependencies and GitHub Actions.

`actions/checkout` and `actions/setup-node` are pinned in `.github/workflows/ci.yml` to full commit SHAs, with version tags retained as trailing comments. Dependabot updates these GitHub Actions pin versions weekly.

- npm updates use `/`, an open-pull-requests limit of 5, and the `develop` target branch.
- GitHub Actions updates use `/` and the `develop` target branch.
