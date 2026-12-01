# DEV2 Feature E — Subscription Plans

**Status:** Implementation in progress  
**Branch:** `feature/subscription-plans`, based on `develop` at `f0584ce`.

## Repo check and feature gate

- The branch started with a clean working tree. Categories, Seasons, Grandmas, Products, and Boxes are present. The plan slice can proceed independently of Feature D and of customer subscription checkout.
- `1796002000003-CreateSubscriptionPlansTable` and the `SubscriptionPlan` entity already exist. No schema change is planned. Reuse the mandatory box link and optional Season link, and keep plan price independent of the linked product price.
- `1796002000005-CreateSubscriptionsTables` already defines `FK_subscriptions_plan` with `ON DELETE RESTRICT`. The existing subscription database suite covers rejection of a referenced plan deletion. G7/U13 still need verification at the HTTP boundary.
- `AppModule` already imports the shared `SubscriptionsModule`. Add the plan service and controllers there and coordinate the checkout read interface with Developer 3 under G10.

## Contract and ownership

Follow the current Swagger paths, schemas, filters, status codes, and permissions. Developer 2 owns these seven operations.

| Access | Operations |
|---|---|
| Public | `GET /subscription-plans`, `GET /subscription-plans/{planId}` |
| `subscriptions.view` | `GET /admin/subscription-plans`, `GET /admin/subscription-plans/{planId}` |
| `subscriptions.manage_plans` | `POST /admin/subscription-plans`, `PUT /admin/subscription-plans/{planId}`, `DELETE /admin/subscription-plans/{planId}` |

Both lists paginate and accept `plan_type` and `grandma_id` filters. Admin list also accepts `availability_status`. Public reads expose active plans. Admin reads include plans at any availability. Responses use the public or admin Grandma and box product shape specified in Swagger. Box contents come from the linked box. Plan updates leave existing subscription price snapshots intact.

Customer checkout, payments, activation, delivery scheduling, cancellation, refunds, and jobs are outside this slice.

## Implementation phases

| Phase | Work and exit criteria |
|---|---|
| P1 — Existing database | Cross-check the entity, migrations, and existing database specs against Swagger, the database design, and ADR-027. Record the existing P1 and FK evidence and any discrepancy. Preserve the database schema and applied migrations. |
| P2 — Service | Keep the plan repository in Subscriptions. Implement filtered reads and transactional create, update, and delete with shared activity logging. Validate Grandma, optional Season, and a box owned by the selected Grandma through owning-module interfaces. Reuse existing product data and projections where they fit. Add a narrow active-plan read interface for checkout once its caller contract is agreed. Use PostgreSQL's named subscription FK to handle concurrent references. Translate only that constraint's violation to the documented Arabic 409. |
| P3 — HTTP | Add DTOs and separate public and admin controllers to the existing module. Use shared pagination, validation, Arabic messages, `@Public()`, and admin permission guards. Map explicit public and admin response shapes, including the nested box and its contents. Return 204 for successful delete, 404 for missing plans, and 409 for referenced plans. |
| P4 — Verification | Cover public visibility, admin permissions, DTO validation, pagination, separate plan and box prices, optional Season, same-Grandma box validation, and public versus admin projections. Use PostgreSQL to verify 409 for referenced plans and 204 for unreferenced plans, preserved subscription snapshots on update, and write rollback if audit logging fails. Run the existing plan and subscription database specs and plan HTTP tests, plus the roadmap build, lint, unit, API lint, and E2E gates. |
| P5 — Close | Review the diff against the feature acceptance criteria and security rules. Record actual test commands and results in the feature, status, and progress docs. Verify the plan slice separately from the full Subscriptions feature. |

## Decisions to resolve during implementation

- **U6 / M-20:** User clarification: unavailable Grandmas and their active plans remain visible. The frontend displays «الجدة غير متوفرة مؤقتاً» on Grandma and plan pages. New orders are blocked while the Grandma is unavailable, but her unavailability alone does not block a new subscription to an active plan. Existing orders and subscriptions continue. Grandma status is available via `GET /grandmas/{grandmaId}`; frontend and write-flow integration remains pending.
- **Nested box shape:** Reuse the catalog-owned product read and availability logic. Check whether the existing admin projection can supply all required data and build the public projection from the documented public fields. Coordinate the shared projection with Feature D and leave review aggregation with Feature F.
- **Plan image URL:** The user wants the admin to select an image from the device and the system to handle upload. An admin holding both `products.create_edit` and `subscriptions.manage_plans` can use the existing image upload route and submit its returned URL on the plan. Local storage and plan create/update integration have passed PostgreSQL HTTP tests. Swagger has no plan-only upload operation; frontend integration and plan-only access remain pending.

The seven plan endpoints have been implemented. Test results and outstanding integration work are recorded in [implementation progress](../IMPLEMENTATION_PROGRESS.md) and [Developer 2 pending work](../DEV2-PENDING.md).

## P1 schema assessment — 1 December 2026

The existing entity and migration define the contract fields, the mandatory Box and Grandma foreign keys, optional Season foreign key, numeric plan price, enums, and positive duration and delivery-count checks. The subscription migration defines `FK_subscriptions_plan` with `ON DELETE RESTRICT`. The existing plan database spec covers the plan schema, and the subscription database spec covers the reference restriction. The progress record reports 10 plan database tests passed on 30 November 2026. Those results were not rerun for this assessment.

The shared module is already registered in `AppModule`. P1 requires no new migration. Same-Grandma validation and HTTP conflict mapping remain service and HTTP work. The database schema does not enforce that a plan's Box belongs to its Grandma.

P1 source assessment is complete. The roadmap's migration verification gate remains pending until the test phase.
