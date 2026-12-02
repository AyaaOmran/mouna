# Developer 2 pending work

This tracker covers the merged Categories and seasons (A), Grandmas (B), and Products and boxes (C) features on `develop`. Branch integration is complete; rows below are remaining implementation or verification work. Rows marked Done record completed decisions or integrations, not a claim that every feature is Verified.

| ID | Feature | File / area | Dependency or required interface | Remaining work | Next action | Status |
|---|---|---|---|---|---|---|
| G1 | A | Category/season public and admin controllers; `catalog.module.ts` | Existing shared implementation | Registered admin routes enforce OR read access and the write key. | Keep the authenticated HTTP coverage. | Done |
| G2 | A | Category/season admin controllers and services | Existing shared implementation | Category and season mutations share the Identity activity writer. Category rollback is PostgreSQL tested. | Keep the authenticated HTTP and rollback coverage. | Done |
| G3 | A | `season.service.ts` | Shared pagination helper | The feature uses the shared implementation. | Preserve the documented response shape. | Done |
| G4 | A | `category.service.ts`, `season.service.ts` | Shared Arabic catalog messages | The feature uses the shared implementation. | Preserve the documented response shape. | Done |
| U3 | A | `store-date.service.ts`, `season.service.ts` | Existing shared implementation | The shared store-date provider uses STORE_TIMEZONE and defaults to Asia/Damascus. | Keep timezone boundary coverage. | Done |
| U7 | A | Category API/schema | User-approved `allows_shipping` field | Field is in the entity, migration, DTOs, and Swagger contract | Covered by the category implementation | Done |
| U2 | A | Admin season list | User decision to follow the Swagger array response | Controller returns the documented array shape | Covered by the season implementation | Done |
| G1 | B | `grandmas.module.ts`, admin controllers, public controllers | Existing shared implementation | Registered admin routes enforce required route permissions and check status changes inside the update transaction. | Keep the authenticated HTTP coverage. | Done |
| G2 | B | `grandmas.service.ts`, admin controllers | Existing shared implementation | Grandma, recipe and voice mutations call the shared writer with their transaction and authenticated actor. | Keep the authenticated HTTP coverage. | Done |
| G3 | B | `grandmas.service.ts` | Shared pagination helper | The feature uses the shared implementation. | Preserve the documented response shape. | Done |
| G4 | B | `grandmas.service.ts` | Shared Arabic catalog messages | The feature uses the shared implementation. | Preserve the documented response shape. | Done |
| G5 | B | `admin-audio.controller.ts`, `grandmas.module.ts` | Existing shared implementation | Audio and QR routes are registered. Audio uses shared media storage and QR URLs use PUBLIC_WEB_ORIGIN. | Supply the production media and website origins and verify delivery in the deployment environment. | Done |
| G8 | B | `grandmas.responses.ts` | ADR-029 removes grandma ratings | Removed the obsolete response field and rating TODOs | Verify public response schemas in full integration tests | Done |
| G1 | C | `products.module.ts`, admin product/image controllers | Existing shared implementation | Registered admin routes enforce route permissions and check product price, stock and availability changes under a row lock. | Keep the authenticated HTTP coverage. | Done |
| G2 | C | `products.service.ts`, `admin-products.controller.ts` | Existing shared implementation | Product and image metadata mutations call the shared writer in the same transaction. | Keep the audit and rollback tests. | Done |
| G3 | C | `products.service.ts` | Shared pagination helper | The feature uses the shared implementation. | Preserve the documented response shape. | Done |
| G4 | C | `products.service.ts` | Shared Arabic catalog messages | The feature uses the shared implementation. | Preserve the documented response shape. | Done |
| G5 | C | `common/storage/media-storage.ts`, image upload controller | Shared local/S3 `MediaStorage` port | The protected upload route is registered and uses shared local/S3 media storage. | Verify production delivery with the deployment configuration. | Done |
| G9 | C | `products.service.ts`, `category.service.ts`, `grandmas.service.ts` | Manager-aware owning-module read methods | Product writes now use CategoryService and GrandmasService within the same transaction | PostgreSQL product integration and authenticated HTTP coverage | Done |
| U7 | C | Box shipping validation and feature docs | Resolved rule: free-text BoxItems describe contents and inherit the box category/channel eligibility; linked Product items must each allow shipping | Rule is implemented and covered by product integration tests | Carry the same rule into checkout/order validation when that feature is integrated | Done |
| G1 | F | Reviews POST guard | CONFIRMED — global `JwtAuthGuard` and `PermissionsGuard`, `Roles(UserRole.CUSTOMER)`, `adminActor(request).id`. `src/modules/identity/identity.module.ts § IdentityModule`; `src/modules/identity/activity-log.service.ts § adminActor` | Guard dependency present | P4 exercises both guards after U14 | Done |
| G4 | F | Reviews HTTP errors | CONFIRMED — shared `catalogMessages.notFound`, Arabic validation/fallback, and Arabic review conflict messages. `src/common/catalog-messages.ts § catalogMessages`; `src/modules/reviews/reviews.service.ts § ReviewsService.submit` | Review-side messages are ready. | Verify the HTTP envelope after G8 in the testing handoff. | Done |
| G8 | F | Reviews and Orders integration | Transaction-aware order eligibility, guarded review route, order-detail projection and transactional admin delivery history are integrated. The merged delivery-to-review HTTP flow passed. | Preserve integration coverage. | Done |
| G9 | F / D | Product rating integration | `ProductRatingsService` is used by Catalog. PostgreSQL coverage verifies product-only aggregation and rollback isolation; HTTP coverage verifies submitted reviews update the product average. | Preserve rating sort and review integration coverage. | Done |
| U14 | F | Customer-only POST contract | CONFIRMED — Swagger and the prepared controller now include `403 FORBIDDEN` for the customer role gate. `docs/api/swagger.yaml § POST /orders/{orderId}/reviews, Forbidden` | Contract amendment and role metadata are ready. | Verify both admin roles after G8 in the testing handoff. | Done |
| U17 | F | Delivered order without delivered history | CONFIRMED — The Reviews POST fallback and Swagger missing-history responses are ready. `src/modules/reviews/reviews.service.ts § ReviewsService.submit`; `docs/api/swagger.yaml § POST /orders/{orderId}/reviews, Order.review_deadline` | Developer 3's history invariant, repair audit and GET projection are tracked under G8. | Verify both behaviors after G8 in the testing handoff. | Done |

## Shared feature status

- Payment provider: real-provider integration is deferred by the user and is outside the current work. The development/test mock payment flow remains implemented.
- Feature E follow-up: a box Grandma change is rejected while a plan references it, with PostgreSQL verification. Unavailable Grandmas and their active plans remain visible; the frontend can read Grandma status via `GET /grandmas/{grandmaId}`. Checkout rejects products whose Grandma is unavailable. Grandma unavailability alone does not block a new subscription to an active plan. Existing orders and subscriptions continue. Frontend messaging remains pending.
- Plan image upload: runtime and Swagger permit either `products.create_edit` or `subscriptions.manage_plans`, with HTTP coverage for both.
- Referenced box extension removal returns a documented 422 validation response instead of an unhandled database error. PostgreSQL HTTP coverage passed.
- Shared error handling: global validation messages and fallback HTTP errors now use Arabic messages while retaining technical field names and codes. The plan HTTP suite and full test suites passed; module-specific messages should continue to follow the Arabic-only rule.
- Full E2E follow-up: the four checkout reference and delivery availability GETs now have public metadata. With Redis running and test DB settings loaded before collection, the rerun passed 55 tests. One unrelated auth throttling test was skipped because its opt-in flag was unset.
- Subscription delivery reminders are implemented and tested with a per-delivery database constraint and BullMQ recovery. The sweep runs every five minutes and cannot recover a missed reminder after the delivery day begins in Asia/Damascus.
- Subscription creation, expiry, customer/admin subscription routes, delivery status, refunds and mock payment activation are implemented and covered by PostgreSQL/Redis E2E. The approved 30-minute deadline and 10% commission are configured in `mouna_dev`; provision both in other environments when ready. Production S3 verification remains pending.

- 1 December 2026: the three features use the global guards, transactional activity writer and shared catalog helpers. See implementation progress for the latest test results.
- Swagger is unchanged. Its product-create description references `boxes_gifts`. Runtime authorization uses the permission catalogue in ADR-019.
- Live S3 delivery requires the deployment bucket, region, runtime identity, and media and website origins. See [Configuration and environment](../engineering/CONFIGURATION_AND_ENVIRONMENT.md). Live verification is deferred to the final test step.
- Q7: permanent cooked-food shipping protection and migration passed verification. Migration 1796002000011 is applied and the categories are seeded on `mouna_dev` and `mouna_test`. Apply it to other target environments before the updated seed. If the original cooked-food name is absent in a nonempty category table, resolve its identity before migration.
- Production media: the shared storage adapter supports local development storage. Production S3 configuration and live verification remain pending until deployment infrastructure is available.
- ADR-029 product review aggregates belong to the Reviews feature.

- Categories, Grandmas, and Products code is merged into `develop` at `ba1bcf6`.
- Final local verification against `mouna_test` passed: 55 focused tests and 23 E2E tests, with no skips or TODOs in those runs. Build and lint passed with lint warnings.
- Grandmas and Categories and seasons are Verified. Products and boxes remains Implemented. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md).
