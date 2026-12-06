# MONAT (مونة الجدّات) — Project Overview

## 1. Product Summary
**MONAT (مونة الجدّات)** is an Arabic-first e-commerce backend platform connecting customers with home-cooking grandmas, each offering her own pantry goods, cooked meals, and curated boxes. The platform supports regular, scheduled, international shipping, event, and gift orders, alongside recurring box subscriptions.

- **User-facing language:** Arabic only
- **Currency & timezone:** SYP · `Asia/Damascus`
- **API contract:** OpenAPI 3 (`swagger.json` / `docs/api/swagger.yaml` v3.6.0), served at `/api/v1/docs`

---

## 2. Architecture & Tech Stack
The backend is built as a **modular monolith**: a single NestJS process backed by one PostgreSQL database and one Redis instance.

| Layer | Technology |
|---|---|
| Framework & Runtime | NestJS 12, TypeScript (native ESM / `NodeNext`), Node.js 24 (`>=24 <25`) |
| Database & ORM | PostgreSQL, TypeORM (`synchronize: false`, CLI forward migrations via `tsx`) |
| Queues & Rate Limiting | Redis (`ioredis`), BullMQ (`payments`, `notifications` queues), Redis-backed Throttler |
| Realtime | Socket.IO (`/orders`, `/chat`, notifications) + PostgreSQL `LISTEN/NOTIFY` |
| Security | Argon2id password hashing, JWT access + refresh tokens, `Helmet`, global `JwtAuthGuard` & fail-closed `PermissionsGuard` |
| Media & Integrations | Pluggable storage (`local` / `S3`), SMS adapter (`console` / `mock` / `UltraMsg`), Payment gateway adapter (`MockPaymentGateway`) |
| Testing & CI | Vitest (unit, integration, E2E), GitHub Actions (`.github/workflows/ci.yml`) |

---

## 3. Core Domain Modules (`project/src/`)
- **Identity & Access (`modules/identity`):** Phone OTP authentication, JWT sessions, account profile (`/me`), customer address book (max 5 active addresses with pessimistic lock), admin customer management, Super Admin management, 24 function-level permissions, transactional activity logging, and singleton system settings.
- **Catalog & Grandmas (`modules/catalog`, `modules/grandmas`):** Categories (with permanent shipping protection for `cooked_food`), seasons, grandma profiles, Grandma of the Month, recipes, voice messages with QR links, products, boxes, and pessimistic stock reservation.
- **Delivery & Shipping (`modules/delivery`):** Cascading location model (`cities` → `delivery_zones`, `shipping_countries` → `shipping_cities`), delivery periods, delivery settings, and delivery availability calculation.
- **Orders & Reviews (`modules/orders`, `modules/reviews`):** Unified checkout (regular, scheduled, shipping, event, gift), 7-status order lifecycle (`pending`, `confirmed`, `preparing`, `ready`, `out_for_delivery`, `delivered`, `cancelled`), realtime status updates via Socket.IO, and item-level reviews.
- **Payments & Refunds (`modules/payments`):** Payment methods, payment transactions, idempotent webhook handling, and refund recording.
- **Subscriptions (`modules/subscriptions`):** Box-linked subscription plans, customer subscriptions, generated delivery schedules, cancellation requests, and BullMQ expiry/reminder jobs.
- **Notifications, Reports & Chatbot (`modules/notifications`, `modules/reports`, `chatbot`):** User notifications, admin dashboard and reports (sales, subscriptions, grandma dues), and a Redis-rate-limited Socket.IO chatbot.

---

## 4. Database Overview
- **38 application tables** grouped across 6 domains (Catalog & Grandmas, Identity & Access, Delivery & Shipping, Subscriptions, Payments, Orders & Reviews).
- **32 timestamped forward migrations** under `project/src/database/migrations/` (never run on app boot; verified via drift check).
- **Explicit idempotent seeds** for reference data (cities, delivery zones, shipping countries/cities, payment methods, categories) and development data.

---

## 5. Repository Structure
```text
.
├── ci-cd/                        # CI/CD pipeline configuration and guide
├── docs/                         # Detailed feature, API, ADR, and database docs
├── project/                      # NestJS backend source code, migrations, config
├── test/                         # Integration and E2E test suites + test/README.md
├── AI_TOOLS.md                   # AI tools usage and team work split
├── PERFORMANCE_OPTIMIZATION.md   # Indexing, locking, pagination, and Redis limits
├── PROJECT_OVERVIEW.md           # This file
├── README.md                     # Quick start and local setup
├── database-erd.svg              # PostgreSQL Entity Relationship Diagram
├── role-permission-design.svg    # Roles and 24-permission hierarchy diagram
├── swagger.json                  # Bundled OpenAPI 3.6.0 specification
└── system-design.svg             # High-level system architecture diagram