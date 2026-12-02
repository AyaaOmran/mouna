# Implementation status

Most features in the table below remain Not Started. As of **29 November 2026**, **checkout reference data** is **Implemented**: public `GET /delivery-zones`, `GET /shipping-countries`, `GET /payment-methods`, and `GET /delivery/availability`, with delivery-module unit tests and delivery-availability E2E tests recorded in [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md). **Delivery availability is not Verified** until Q22 closes (product `lead_time_days` via `product_ids`).
Grandmas is Verified. Categories and seasons and Products and boxes are Implemented, with Q7 enforcement deferred. The progress and pending files record local verification and production media follow-up.

| Feature | Status | Blocker |
|---|---|---|
| Authentication and OTP | Not Started | Live SMS vendor unresolved. The port can still be built. |
| Account profile | Implemented | Unit and `_test` database E2E coverage pass; live SMS delivery remains configuration-dependent. |
| Addresses | Implemented | HTTP, service, 5-address lock and e2e tests; update-in-place until Orders/Subscriptions reference check lands |
| Notifications | Implemented | HTTP and unit coverage added; database/full HTTP verification remains pending. Verified status requires executed PostgreSQL and HTTP suites. |

| Public catalog | Verified | Public settings, product list and detail, filters and ranking passed PostgreSQL and HTTP tests. Item review submission remains Feature F work. |
| Grandmas | Verified | Required PostgreSQL and HTTP feature tests passed. Production audio delivery requires deployment verification. |
| Products and boxes | Implemented | Product shipping uses the stored category flag. Production image delivery requires deployment verification. |
| Categories and seasons | Implemented | Public and admin routes are registered. The permanent cooked-food shipping restriction is deferred. |
| Cart boundary | Not Started | |
| Orders and scheduling | In Progress | Customer checkout, list, detail, and cancel exist. Admin list, detail, `PATCH /admin/orders/{orderId}` (delivery note and cash paid), approve, reject, `POST /admin/orders/{orderId}/status`, `PUT /admin/orders/{orderId}/shipment`, `POST /admin/orders/{orderId}/cancel`, and `POST /admin/orders/{orderId}/refunds` are implemented. Socket.IO is not. Not **Verified**. |
| Shipping orders | Not Started | |
| Event orders | Not Started | |
| Gifts | Not Started | |
| Payments and refunds | In Progress | Payment initiation, status, verified webhook, subscription refunds, and admin order refund recording are implemented with a development/test mock and tests passed. Real provider integration remains pending. |
| Reviews | In Progress | Independent Reviews work passed Luna verification, including PostgreSQL concurrency and rollback. G8 gates route registration and Orders detail integration. Live Reviews HTTP tests and G9 verification are pending (testing agent). |
| Subscriptions | In Progress | Plan, customer and admin operations, mock payment activation and delivery reminders are implemented and tested. Real provider integration remains pending. The 30-minute deadline is configured in `mouna_dev`. Feature not **Verified**. |
| Delivery reference data | Implemented | Public reference GETs including availability. **Not Verified** for ADR-021 product `lead_time_days` on `GET /delivery/availability` until Q22 / Catalog. |
| Dashboard | Not Started | "Preparation approaching" uses the 7-day default in Q16. |
| Reports | Not Started | |
| Admin customers | Not Started | |
| Super Admin | Not Started | |
| Static pages | Not Started | Backend has no work beyond refusing a CMS. |

Feature E Subscription Plans: plan services and seven HTTP routes are implemented on branch `feature/subscription-plans`. Focused tests passed, and the latest Redis-backed full HTTP suite passed 56 tests with one opt-in auth throttling test skipped. Cross-module follow-up remains pending, so the slice is not Verified. Existing plan schema and subscription foreign key are reused.

Plan input types, optional image URL nullability, and oversized-page handling were checked against Swagger. Shared validation and fallback HTTP error messages are localized in Arabic.

Unavailable Grandmas and their active plans remain visible by user decision. New orders are blocked while Grandma is unavailable, while her unavailability alone does not block a new subscription to an active plan. Frontend messaging and order/subscription integration await those flows. Plan image upload works through the existing image route for an admin with both product-edit and plan-management permissions; frontend integration and plan-only upload access remain pending.

The approved rule rejecting a Grandma change on a box referenced by a plan is implemented in the product update transaction. PostgreSQL product integration tests passed 6/6, and the full Redis-backed E2E run passed 56 tests with one opt-in auth throttling test skipped.

Status values allowed later: In Progress, Blocked, Implemented, Verified.

30 November 2026: ADR-026 and the B1–B23 frontend handoff record accepted design decisions for `/me` permissions, Amazon S3 media storage with type/size limits, and a fixed box-product voice QR. Swagger now documents these additions, but backend endpoints and required tests are pending; feature statuses are unchanged.

28 November 2026: Socket.IO order-status monitoring is an accepted design only (ADR-016); its package installation, gateway, and tests have not started. Feature statuses remain Not Started.

28 November 2026: the package was synchronized with the Arabic v2 spec (ADRs 017–022). Statuses remain Not Started; no code or test was added.

29 November 2026: migration architecture audit completed as documentation only (ADRs 023-025). `src/database/data-source.ts` remains empty, `package.json` has no migration scripts, and no migration or seed exists. Statuses remain Not Started. *(Superseded 30 November 2026 by migration infrastructure and reference/category seed scripts below.)*

29 November 2026: migration infrastructure implemented under ADRs 023-025. `database.config.ts` and `data-source.ts` are populated, 11 npm scripts are wired, `tsx@4.23.15` is installed, and 14 migration infrastructure tests pass on disposable PostgreSQL. `app.enableShutdownHooks()` is wired. No application migration or feature was added. Feature statuses remain Not Started. *(Superseded: additional migration, reference-seed, and category-seed scripts exist; see IMPLEMENTATION_PROGRESS.)*

30 November 2026: Category reference seed npm scripts (`db:seed:categories`, `db:test:seed:categories`, `db:seed:categories:prod`) and PostgreSQL integration tests are wired. This does **not** mark the Public catalog feature or full Categories and seasons API Verified. Q7 remains open.
