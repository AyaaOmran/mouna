# MONAT (مونة الجدّات) — Backend API

منصة متجر إلكتروني تجمع عدة جدّات، لكل جدة منتجاتها ومونتها وصناديقها. يدعم المشروع الطلبات العادية والمجدولة وطلبات الشحن الخارجي والمناسبات والهدايا والاشتراكات الدورية.

REST API built with **NestJS 12 · TypeScript (native ESM) · PostgreSQL · TypeORM · Redis · BullMQ · Socket.IO · Vitest**.

## Architecture
Modular monolith — one process, one PostgreSQL, one Redis.
- System design: [`system-design.svg`](system-design.svg)
- ERD: [`database-erd.svg`](database-erd.svg)
- Roles & permissions: [`role-permission-design.svg`](role-permission-design.svg)
- Decisions: [`docs/architecture/ARCHITECTURE_DECISIONS.md`](docs/architecture/ARCHITECTURE_DECISIONS.md)

## Main features
Auth with phone OTP + refresh tokens · catalog (grandmas, products, boxes, seasons) · unified checkout (regular / scheduled / shipping / event / gift) · electronic payments + webhook · subscriptions with deliveries · reviews · admin dashboard & reports · 24 function-level permissions · realtime order-status (Socket.IO). Arabic only.

## Run locally
Requirements: Node.js 24 (`>=24 <25`), PostgreSQL, Redis.

```bash
cd project
npm ci
cp .env.example .env        # fill DB_*, REDIS_URL, JWT_ACCESS_SECRET, CORS_ORIGIN
npm run db:migration:run    # apply migrations (never run on app boot)
npm run start:dev
```
For tests, copy `.env.test.example` to `.env.test` and use a database whose name ends with `_test` (`NODE_ENV=test` loads `.env.test` first, then `.env`).

Swagger UI: `http://localhost:3000/api/v1/docs` (set up in `project/src/main.ts`). API contract: [`swagger.json`](swagger.json) (v3.6.0).

## Tests
See [`test/README.md`](test/README.md). Quick: `npm test` (unit), `npm run test:e2e`, `npm run test:cov`.

## Other docs
[`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md) · [`PERFORMANCE_OPTIMIZATION.md`](PERFORMANCE_OPTIMIZATION.md) · [`AI_TOOLS.md`](AI_TOOLS.md) · [`swagger.json`](swagger.json) · [`ci-cd/README.md`](ci-cd/README.md) · `docs/` (features, API, database, engineering).
