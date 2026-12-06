# CI/CD — مونة الجدّات (MONAT)

**ملخص عربي:** البايبلاين شغّال على GitHub Actions من الملف `.github/workflows/ci.yml`. فيه مراحل Security، Build and Test، E2E، وبعدين Deploy (على دفع `develop` أو تشغيل يدوي). الـ Deploy ما بيرفع على سيرفر حقيقي؛ بيبني حزمة release وبيرفعها كـ artifact، وبعد التنزيل لازم يتعمل `npm ci --omit=dev` جوا الحزمة. ما في Docker ولا GitLab CI بهالمشروع.

---

## Pipeline overview

Continuous integration and the documented deploy-artifact step live in one GitHub Actions workflow:

**[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)**

`ci-cd/pipeline.yml` in this folder is a **reference copy** of that live workflow (for submission/review). Edit the live file under `.github/workflows/` when changing the pipeline.

There is **no Docker**, **no docker-compose**, and **no GitLab CI** in this repository. No repository secrets or variables are required for the current jobs.

## Stages and jobs

| Stage | Job (`name:`) | What it does |
| --- | --- | --- |
| Security | **Security** | `npm ci` then `npm audit --audit-level=high --omit=dev` in `project/`. No Postgres or Redis. |
| Build and Test | **Build and Test** | Migration immutability script, lint, API lint, build, test migrations, pending-migration check, schema drift check (`db:test:migration:check`), then `npm test`. Needs PostgreSQL 18. |
| E2E | **E2E** | Test migrations, seed reference data and categories, then `npm run test:e2e`. Needs PostgreSQL 18 and Redis 7. |
| Deploy | **Deploy** | After all three jobs succeed: build again, assemble a release folder (`dist`, `package.json`, `package-lock.json`, `docs/chatbot-knowledge`), verify an isolated `npm ci --omit=dev` + entry check, upload the package as the `monat-release` artifact. **Does not** SSH or publish to a live host. |

Job display names (`name: Security`, `Build and Test`, `E2E`, `Deploy`) must stay stable if branch protection later requires those exact check names.

## Triggers

| Event | Jobs |
| --- | --- |
| Push to `main` | Security, Build and Test, E2E (Deploy is skipped) |
| Push to `develop` | Security, Build and Test, E2E, then Deploy |
| Pull request targeting `main` or `develop` | Security, Build and Test, E2E (Deploy is skipped via `if:`) |
| `workflow_dispatch` (manual) | All jobs including Deploy |

Hardening already in the workflow: `permissions: contents: read`, concurrency cancellation per ref, 15-minute job timeouts, and Actions pinned by full commit SHA.

## Secrets and variables

**None required** for the current pipeline. CI injects test DB/Redis connection values as job `env` and service containers. A future real deploy would need host credentials (for example SSH keys or a platform token); those are not configured here.

## Deploy approach and limitation

There is no application server attached to this repository for continuous delivery. The **Deploy** job therefore:

1. Installs and builds in `project/`
2. Packs an **installable** layout under `project/release/`:
   - `dist/` (entry `dist/main.js` from Nest / `tsconfig.build.json`)
   - `package.json` and `package-lock.json` (for a fresh production install)
   - `docs/chatbot-knowledge` (chatbot corpus; resolved by walking up from the module / cwd)
3. Copies that package to an isolated temp directory, runs `npm ci --omit=dev` there, checks `dist/main.js` syntax, and asserts that `@nestjs/core` resolves from that copy’s `node_modules` (not from `project/node_modules`)
4. Uploads **`project/release` without `node_modules`** as the `monat-release` artifact

**On any host that consumes the artifact**, production dependencies must be installed **inside** the unpacked release directory:

```bash
cd <unpacked-monat-release>
npm ci --omit=dev
node dist/main
# Full boot still needs production env: Postgres, Redis, JWT, SMS, storage, etc.
```

Do not run the app from `project/` while expecting the release tree to reuse `project/node_modules`. Node module resolution walks parent directories; a correct deploy always installs into the release package itself.

A commented placeholder in the workflow shows where an SSH/`rsync` or platform deploy step would go. Until a host exists, the artifact **is** the deploy output. CI does **not** claim a full application boot (no Postgres/Redis/env in the Deploy job).

## Run the same steps locally

From the repository root, with **PostgreSQL** and (for E2E) **Redis** available, and Node from `project/.nvmrc` (24):

```bash
cd project
npm ci
npm run lint
npm run api:lint
npm run build
# Configure test DB env (or use values matching CI), then:
npm run db:test:migration:run
npm run db:test:migration:show
npm run db:test:migration:check
npm test
# E2E also needs Redis + JWT/SMS test env as in the E2E job:
npm run db:test:seed:reference
npm run db:test:seed:categories
npm run test:e2e
```

Local release pack and independent install (mirrors Deploy):

```bash
cd project
npm ci && npm run build
rm -rf release
mkdir -p release/docs
cp -R dist package.json package-lock.json release/
cp -R ../docs/chatbot-knowledge release/docs/chatbot-knowledge
# Independent install: use a copy outside project/ so Node cannot see project/node_modules
rm -rf /tmp/monat-release-verify
mkdir -p /tmp/monat-release-verify
cp -R release/. /tmp/monat-release-verify/
cd /tmp/monat-release-verify
npm ci --omit=dev
node --check dist/main.js
# Full start still needs env + Postgres + Redis:
# node dist/main
```

Migration immutability (same as CI):

```bash
bash scripts/check-migration-immutability.sh
```
