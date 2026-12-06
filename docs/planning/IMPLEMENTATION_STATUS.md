# Implementation status

Checkout reference data is Implemented: public `GET /delivery-zones`, `GET /shipping-countries`, `GET /payment-methods`, and `GET /delivery/availability`. The real-product lead-time availability E2E passed; see [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md).
Grandmas and Categories and seasons are Verified. Products and boxes is Implemented. The progress and pending files record local verification and production media follow-up.

Catalog, Grandmas, Subscriptions, and Reviews organize HTTP DTOs in their respective module `dto/` directories. Verification for this refactor is recorded in [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md).

| Feature | Status | Blocker |
|---|---|---|
| Authentication and OTP | Verified | Random 6-digit WhatsApp OTP, mock demo-code, fallback demo-code hashing, 60-second refresh grace and per-chain reuse revocation pass focused unit and auth E2E coverage. Live UltraMsg delivery remains configuration-dependent. |
| Account profile | Implemented | Phone-change random WhatsApp OTP and mock/fallback hash handling pass unit and `_test` database E2E coverage; live SMS delivery remains configuration-dependent. |
| Addresses | Implemented | Cascading locations complete (7/7, ADR-031): required `city_id`, zone∈city validation, derived `city` text. Full suite recorded in Phase 7 progress. |
| Notifications | Verified | PostgreSQL and Socket.IO E2E, account HTTP, and Redis-backed reminder suites passed. Deployment needs migration `1796002000013` and frontend integration. |
| Customer chatbot | Implemented | The prompt asks for short, direct Arabic answers with only essential steps. Live verification of response length and React integration remain pending. Missing knowledge files disable chat without stopping application startup. |

| Public catalog | Verified | Public settings, product list and detail, filters and ranking passed PostgreSQL and HTTP tests. Item review submission remains Feature F work. |
| Grandmas | Verified | Required PostgreSQL and HTTP feature tests passed. Local production audio delivery requires a persistent media mount and HTTPS readback after deployment. |
| Products and boxes | Implemented | Product shipping uses the stored category flag. Local production image delivery requires a persistent media mount and HTTPS readback after deployment. |
| Categories and seasons | Verified | Cooked-food shipping protection and category/season operations passed local PostgreSQL and HTTP verification. Migration 0011 is applied to `mouna_test`. |
| Cart boundary | Not Started | |
| Orders and scheduling | In Progress | Customer checkout, list, detail, and cancel exist. Admin list, detail, `PATCH /admin/orders/{orderId}` (delivery note and cash paid), approve, reject, `POST /admin/orders/{orderId}/status`, `PUT /admin/orders/{orderId}/shipment`, `POST /admin/orders/{orderId}/cancel`, and `POST /admin/orders/{orderId}/refunds` are implemented. Socket.IO E2E includes permission revocation and reconnect recovery. Deployment needs migrations `1796002000014` for order events and `1796002000015` for the timeline index, plus frontend integration. |
| Shipping orders | In Progress | Cascading locations complete (7/7): checkout requires `shipping_city_id`; fee snapshot and shipment write unchanged. Other shipping follow-ups may remain outside ADR-031. |
| Event orders | Not Started | |
| Gifts | Not Started | |
| Reviews | Verified | Required unit, PostgreSQL and HTTP checks passed, including the merged delivery-to-review flow. |
| Payments and refunds | In Progress | Payment/refund response Ids now serialize as strings per Swagger. Mock payments can be enabled explicitly in staging or production and return HTTP 200. A cash or missing order payment method cannot start `POST /payments`. Live redirect, session expiry and reconciliation require a real gateway. |
| Subscriptions | In Progress | Plan, customer and admin operations, mock payment activation and delivery reminders are implemented and tested. Admin cancellation/delivery response Ids now serialize as strings per Swagger. Real provider integration remains pending. The 30-minute deadline is configured in `mouna_dev`. Feature not **Verified**. |
| Delivery reference data | Implemented | Cascading locations complete (7/7, ADR-031): `GET /cities`, zone `city_id` filter, shipping cities list/seed. Availability Verified still gated by Q22 product E2E note in the feature file. |
| Dashboard | Verified | `npm.cmd run build` passed; `npm.cmd run lint` passed with 0 errors; reports unit suite passed 7/7; `test/reports/reports.e2e-spec.ts` passed 5/5 on `mouna_test`. "Preparation approaching" uses the 7-day default in Q16. |
| Reports | Verified | `npm.cmd run build` passed; `npm.cmd run lint` passed with 0 errors; reports unit suite passed 7/7; `test/reports/reports.e2e-spec.ts` passed 5/5 on `mouna_test`. |
| Admin customers | Implemented | Address details are now included with `customers.view`; full E2E verification is blocked locally by unavailable Redis/PostgreSQL setup. |
| Super Admin | Implemented | Edit/manage/create/delete permission assignments automatically expand to include the matching `*.view` permission. Migration `1796002000013` removes legacy unused customer permission keys. |
| Static pages | Not Started | Backend has no work beyond refusing a CMS. |

Feature E Subscription Plans: plan services and seven HTTP routes are implemented on branch `feature/subscription-plans`. Focused tests passed, and the latest Redis-backed full HTTP suite passed 56 tests with one opt-in auth throttling test skipped. Cross-module follow-up remains pending, so the slice is not Verified. Existing plan schema and subscription foreign key are reused.

Plan input types, optional image URL nullability, and oversized-page handling were checked against Swagger. Shared validation and fallback HTTP error messages are localized in Arabic.

Unavailable Grandmas and their active plans remain visible by user decision. New orders are blocked while Grandma is unavailable, while her unavailability alone does not block a new subscription to an active plan. Frontend messaging remains pending. Plan image upload accepts either product-edit or plan-management permission.

The approved rule rejecting a Grandma change on a box referenced by a plan is implemented in the product update transaction. PostgreSQL product integration tests passed 6/6, and the full Redis-backed E2E run passed 56 tests with one opt-in auth throttling test skipped.

Status values allowed later: In Progress, Blocked, Implemented, Verified.

6 December 2026: Cascading locations **complete (7/7)**. Contract **3.6.0**; frontend handoff at `docs/frontend/cascading-locations-handoff.md`. Migration chain up/down/up for 0017–0020 verified; see Phase 7 progress for suite numbers.

6 December 2026: Cascading locations Phase 2 (local `cities` + `delivery_zones.city_id` migration and reference seed) is done. Phase 1 docs remain. No public API/Swagger change yet. Feature statuses are unchanged.

6 December 2026: Cascading locations (City → Delivery Zone; Shipping Country → Shipping City) is planned in seven phases. Phase 1 (documentation only) is done: ADR-031 accepted, ADR-021 marked Extended, and Q33–Q36 resolved. No schema, seed, API, or application code changed in this phase. Feature statuses are unchanged.

30 November 2026: ADR-026 and the B1–B23 frontend handoff record accepted design decisions for `/me` permissions, Amazon S3 media storage with type/size limits, and a fixed box-product voice QR. Swagger now documents these additions, but backend endpoints and required tests are pending; feature statuses are unchanged.

28 November 2026: ADR-016 defined the order status monitoring protocol. The implementation and test record are in [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md).

28 November 2026: the package was synchronized with the Arabic v2 spec (ADRs 017–022). Statuses remain Not Started; no code or test was added.

29 November 2026: migration architecture audit completed as documentation only (ADRs 023-025). `src/database/data-source.ts` remains empty, `package.json` has no migration scripts, and no migration or seed exists. Statuses remain Not Started. *(Superseded 30 November 2026 by migration infrastructure and reference/category seed scripts below.)*

29 November 2026: migration infrastructure implemented under ADRs 023-025. `database.config.ts` and `data-source.ts` are populated, 11 npm scripts are wired, `tsx@4.23.15` is installed, and 14 migration infrastructure tests pass on disposable PostgreSQL. `app.enableShutdownHooks()` is wired. No application migration or feature was added. Feature statuses remain Not Started. *(Superseded: additional migration, reference-seed, and category-seed scripts exist; see IMPLEMENTATION_PROGRESS.)*

30 November 2026: Category reference seed npm scripts (`db:seed:categories`, `db:test:seed:categories`, `db:seed:categories:prod`) and PostgreSQL integration tests are wired. This does **not** mark the Public catalog feature or full Categories and seasons API Verified. Q7 remains open.
