# ADR-026: GitHub Actions CI

**Status:** Accepted, 5 December 2026.

**Context:** CI needs a provider-specific pipeline for validation, testing, migration gates, and dependency security checks. The repository already uses GitHub-hosted workflows, and the implementation must describe the checks that run rather than a provider-neutral proposal.

**Decision:** GitHub Actions is the CI provider. `.github/workflows/ci.yml` is the pipeline contract. The repository requires Node.js `>=24 <25` through `package.json`'s `engines` field and uses `.nvmrc` value `24` for local Node version selection.

The workflow has three jobs:

- **Build and Test:** runs on Ubuntu with Node 24 and PostgreSQL 18. It checks out the repository, validates migration naming and immutability, installs dependencies with `npm ci`, runs `npm run lint`, `npm run api:lint`, and `npm run build`, applies test migrations with `npm run db:test:migration:run`, verifies that no migrations remain pending with `npm run db:test:migration:show`, performs the ADR-024 entity/schema drift check with `npm run db:test:migration:check`, and runs `npm test`.
- **E2E:** runs on Ubuntu with Node 24, PostgreSQL 18, and Redis 7. It installs dependencies with `npm ci`, applies test migrations, seeds test reference data and categories, and runs `npm run test:e2e`.
- **Security:** runs on Ubuntu without database or Redis services. It checks out the repository, uses Node 24 with npm caching, installs dependencies with `npm ci`, and runs `npm audit --audit-level=high --omit=dev`.

The security dependency resolution uses the repository's `undici` override `^7`. Dependabot runs weekly for npm dependencies and GitHub Actions updates, targeting the `develop` branch with a five-PR limit for npm.

Workflow hardening is: read-only repository contents permission, a workflow/ref concurrency group with cancellation of superseded runs, 15-minute job timeouts, and full commit SHA pinning for `actions/checkout` and `actions/setup-node`, with their version tags retained as trailing comments. Dependabot updates GitHub Actions versions in `.github/workflows/ci.yml` weekly on the `develop` branch.

Migration gates are: applied migration immutability, unique and correctly matched migration timestamps/class names, migration naming and duplicate checks, full test migration application, migration status with no pending migrations, and entity/schema drift detection.

**Consequences:** Pull requests and pushes to `main` and `develop` execute the workflow. Branch protection is configured by the repository administrator outside the repository, with required checks **Build and Test**, **E2E**, and **Security**; branch protection status is not verified by this repository change.

The following are not adopted by this decision: continuous deployment, Docker-based application delivery, and coverage thresholds.
