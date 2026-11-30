# Implementation status

No feature is Implemented or Verified. Categories and seasons has passed independent checks, while its shared integrations and required tests remain pending. See `IMPLEMENTATION_PROGRESS.md` for commands and results.

| Feature | Status | Blocker |
|---|---|---|
| Authentication and OTP | Not Started | Live SMS vendor unresolved. The port can still be built. |
| Account profile | Not Started | |
| Addresses | Not Started | |
| Notifications | Not Started | Arabic text only; no locale preference. |
| Public catalog | Not Started | |
| Grandmas | Not Started | Production file storage unresolved. |
| Products and boxes | Not Started | Cooked-food category identification is an open question. |
| Categories and seasons | In Progress | Public routes and independent E2E checks pass; guarded admin and shared integrations remain pending. |
| Cart boundary | Not Started | |
| Orders and scheduling | Not Started | |
| Shipping orders | Not Started | |
| Event orders | Not Started | |
| Gifts | Not Started | |
| Payments and refunds | Not Started | Live gateway unresolved. The port and fake adapter are in scope. |
| Reviews | Not Started | |
| Subscriptions | Not Started | |
| Delivery reference data | Not Started | Seed values are prepared before launch. |
| Dashboard | Not Started | "Preparation approaching" uses the 7-day default in Q16. |
| Reports | Not Started | |
| Admin customers | Not Started | |
| Super Admin | Not Started | |
| Static pages | Not Started | Backend has no work beyond refusing a CMS. |

Status values: Not Started, In Progress, Blocked, Implemented, Verified.

30 November 2026: ADR-026 and the B1–B23 frontend handoff record accepted design decisions for `/me` permissions, Amazon S3 media storage with type/size limits, and a fixed box-product voice QR. Swagger now documents these additions, but backend endpoints and required tests are pending; feature statuses are unchanged.

28 November 2026: Socket.IO order-status monitoring is an accepted design only (ADR-016); its package installation, gateway, and tests have not started. Feature statuses remain Not Started.

28 November 2026: the package was synchronized with the Arabic v2 spec (ADRs 017–022). Statuses remain Not Started; no code or test was added.

29 November 2026: migration architecture audit completed as documentation only (ADRs 023-025). `src/database/data-source.ts` remains empty, `package.json` has no migration scripts, and no migration or seed exists. Statuses remain Not Started.

29 November 2026: migration infrastructure implemented under ADRs 023-025. `database.config.ts` and `data-source.ts` are populated, 11 npm scripts are wired, `tsx@4.23.15` is installed, and 14 migration infrastructure tests pass on disposable PostgreSQL. `app.enableShutdownHooks()` is wired. No application migration or feature was added. Feature statuses remain Not Started.
