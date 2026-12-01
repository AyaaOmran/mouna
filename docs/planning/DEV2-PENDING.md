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

## Shared feature status

- Payment provider follow-up: replace the development/test mock gateway with a real provider implementation when chosen. Initiation and verified webhook handling, including transactional subscription activation, are implemented and covered by PostgreSQL/Redis HTTP tests. The mock must remain disabled outside development and test. A future provider must supply signature verification, callback correlation and reconciliation for ambiguous initiation failures.
- Feature E follow-up: a box Grandma change is rejected while a plan references it, with PostgreSQL verification. User clarified U6: unavailable Grandmas and their active plans remain visible; focused HTTP coverage passed. The frontend should show «الجدة غير متوفرة مؤقتاً» on Grandma and plan pages and can read her status via `GET /grandmas/{grandmaId}`. Future order writes must reject new orders for unavailable Grandmas. Grandma unavailability alone does not block a new subscription to an active plan. Existing orders and subscriptions continue. Frontend and write-flow integrations remain pending.
- Plan image upload: PostgreSQL-backed HTTP and local-storage verification confirms the existing `POST /admin/uploads/images` URL can be saved on a plan by an admin with both `products.create_edit` and `subscriptions.manage_plans`. Plan-only admins receive 403 on upload. Frontend integration and an upload interface for plan-only admins remain pending.
- Referenced box extension removal returns a documented 422 validation response instead of an unhandled database error. PostgreSQL HTTP coverage passed.
- Shared error handling: global validation messages and fallback HTTP errors now use Arabic messages while retaining technical field names and codes. The plan HTTP suite and full test suites passed; module-specific messages should continue to follow the Arabic-only rule.
- Full E2E follow-up: the four checkout reference and delivery availability GETs now have public metadata. With Redis running and test DB settings loaded before collection, the rerun passed 55 tests. One unrelated auth throttling test was skipped because its opt-in flag was unset.
- Subscription delivery reminders are implemented and tested with a per-delivery database constraint and BullMQ recovery. The sweep runs every five minutes and cannot recover a missed reminder after the delivery day begins in Asia/Damascus.
- Subscription creation, expiry, customer/admin subscription routes, delivery status, refunds and mock payment activation are implemented and covered by PostgreSQL/Redis E2E. Configure the selected 30-minute deadline in other environments. Real-provider integration and production S3 verification remain pending.

- 1 December 2026: the three features use the global guards, transactional activity writer and shared catalog helpers. See implementation progress for the latest test results.
- Swagger is unchanged. Its product-create description references `boxes_gifts`. Runtime authorization uses the permission catalogue in ADR-019.
- Live S3 delivery requires the deployment bucket, region, runtime identity, and media and website origins. See [Configuration and environment](../engineering/CONFIGURATION_AND_ENVIRONMENT.md). Live verification is deferred to the final test step.
- Q7 enforcement is deferred. Cooked food is seeded with shipping disabled. Admins can still edit the flag, and product writes enforce its stored value.
- ADR-029 product review aggregates belong to the Reviews feature.

- Categories, Grandmas, and Products code is merged into `develop` at `ba1bcf6`.
- Final local verification against `mouna_test` passed: 55 focused tests and 23 E2E tests, with no skips or TODOs in those runs. Build and lint passed with lint warnings.
- Grandmas is Verified. Categories and seasons and Products and boxes remain Implemented with Q7 enforcement deferred. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md).
