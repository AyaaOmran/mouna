# Implementation status

Most features in the table below remain Not Started. As of **29 November 2026**, **checkout reference data** is **Implemented**: public `GET /delivery-zones`, `GET /shipping-countries`, `GET /payment-methods`, and `GET /delivery/availability`, with delivery-module unit tests and delivery-availability E2E tests recorded in [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md). **Delivery availability is not Verified** until Q22 closes (product `lead_time_days` via `product_ids`). No feature row is **Verified**; the rest of the project is unchanged and not fully tested.
Products and boxes is also **In Progress**: its implementation and available tests are complete, with security and owning-module integrations still open.

| Feature | Status | Blocker |
|---|---|---|
| Authentication and OTP | Not Started | Live SMS vendor unresolved. The port can still be built. |
| Account profile | Not Started | |
| Addresses | Not Started | |
| Notifications | Not Started | Arabic text only; no locale preference. |
| Public catalog | Not Started | |
| Grandmas | Not Started | Voice upload integration remains pending; the shared local/S3 media adapter is available. |
| Products and boxes | In Progress | Protected routes await Developer 1's guard and activity writer; Category and Grandma module interfaces await integration. |
| Categories and seasons | Not Started | |
| Cart boundary | Not Started | |
| Orders and scheduling | Not Started | |
| Shipping orders | Not Started | |
| Event orders | Not Started | |
| Gifts | Not Started | |
| Payments and refunds | Not Started | Live gateway unresolved. The port and fake adapter are in scope. |
| Reviews | Not Started | |
| Subscriptions | Not Started | |
| Delivery reference data | Implemented | Public reference GETs including availability. **Not Verified** for ADR-021 product `lead_time_days` on `GET /delivery/availability` until Q22 / Catalog. |
| Dashboard | Not Started | "Preparation approaching" uses the 7-day default in Q16. |
| Reports | Not Started | |
| Admin customers | Not Started | |
| Super Admin | Not Started | |
| Static pages | Not Started | Backend has no work beyond refusing a CMS. |

Status values allowed later: In Progress, Blocked, Implemented, Verified.

30 November 2026: ADR-026 and the B1–B23 frontend handoff record accepted design decisions for `/me` permissions, Amazon S3 media storage with type/size limits, and a fixed box-product voice QR. Swagger now documents these additions, but backend endpoints and required tests are pending; feature statuses are unchanged.

28 November 2026: Socket.IO order-status monitoring is an accepted design only (ADR-016); its package installation, gateway, and tests have not started. Feature statuses remain Not Started.

28 November 2026: the package was synchronized with the Arabic v2 spec (ADRs 017–022). Statuses remain Not Started; no code or test was added.

29 November 2026: migration architecture audit completed as documentation only (ADRs 023-025). `src/database/data-source.ts` remains empty, `package.json` has no migration scripts, and no migration or seed exists. Statuses remain Not Started.

29 November 2026: migration infrastructure implemented under ADRs 023-025. `database.config.ts` and `data-source.ts` are populated, 11 npm scripts are wired, `tsx@4.23.15` is installed, and 14 migration infrastructure tests pass on disposable PostgreSQL. `app.enableShutdownHooks()` is wired. No application migration or feature was added. Feature statuses remain Not Started.
