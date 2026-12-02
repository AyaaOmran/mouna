# MONAT Developer 2 roadmap

## 1 December 2026 unavailable-Grandma decision

The user clarified that unavailable Grandmas and their active subscription plans remain public. The frontend should show «الجدة غير متوفرة مؤقتاً» on Grandma and plan pages. New orders are blocked while the Grandma is unavailable, but her unavailability alone does not block a new subscription to an active plan. Existing orders and subscriptions continue. This supersedes earlier U6 statements that describe plan visibility as undecided. Frontend and write-flow implementation remain pending. Swagger M-20 still describes this as open and is unchanged at the user's direction.

## 1 December 2026 review-contract amendment (ADR-029)

The current contract is optional per-product/order-item reviews: submit any nonempty subset through POST /orders/{orderId}/reviews, once per item, before the first delivered timestamp plus 7 days. Each item has independent stars and an optional comment. Remaining items can be reviewed later within that window. Grandma ratings are removed. Earlier order-level review and grandma-aggregate descriptions in this historical document are superseded. Existing database code still requires a forward migration and implementation changes; this amendment does not claim feature verification.


**Status:** Approved  
**Baseline:** `develop` at `0ea343a`, 2026-11-30.  
**Audience:** Terra, implementing one feature at a time. Developer 2 owns only the work below. Work on independent deliverables even while a protected route or cross-module integration waits. [DERIVED — `docs/product/FEATURE_CATALOG.md § Feature catalog`, dependency order applied to the Developer 2 split.]

## 2. Sources read

- CONFIRMED — `README.md § Authority order`, `AGENTS.md § Before coding` and `§ Invariants`; `.cursor/rules/{evidence-first,backend,database,api,testing,security}.mdc § Evidence first / Backend / Database / API / Testing / Security`.
- CONFIRMED — `.cursor/skills/monat-feature-workflow/SKILL.md § MONAT feature workflow`, `.cursor/skills/evidence-first/SKILL.md § Evidence-first MONAT work`, `.cursor/skills/nestjs-universe/SKILL.md § Invariants` and its architecture, ORM, HTTP, auth, testing and performance references.
- CONFIRMED — `docs/features/{categories-and-seasons,grandmas,products-and-boxes,catalog,subscriptions,reviews}.md § 1–19`; `docs/product/BUSINESS_LOGIC.md § Catalog rules, Checkout validation, Inventory, Reviews, Subscription dates, Commission report`; `docs/product/FEATURE_CATALOG.md § Feature catalog`; `docs/product/USER_ROLES_AND_PERMISSIONS.md § Permission catalogue, Route to key mapping, Activity log`; `docs/architecture/MODULES.md § Modules, Dependency direction, Controllers`; `docs/architecture/STATE_MACHINES.md § Order status, Subscription`.
- CONFIRMED — `docs/api/swagger.yaml § info, security, paths and components` (operations below and their referenced schemas); `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018, ADR-022`; `docs/database/DATABASE_DESIGN.md § Columns added to existing tables, Changes to the base model, Constraint changes, Indexes, Types and integrity, Seed data, Stock transaction`; `docs/database/DATABASE_MIGRATIONS.md § Rules, Implemented commands, Validation gates, Migration tests, Rollback, Seeding`; `docs/planning/OPEN_QUESTIONS.md § Open questions, Resolved questions`.
- CONFIRMED — Conflict checks used `originals/Monat_AlJaddat_ERD_v2.md § 1.2, 1.3, 1.4, 3.1, 3.2` for the omitted base columns and conflicting legacy model, and `originals/Monet_AlJaddat_Complete_Merged_Spec_v2.md § 2, 3.2` for the three categories and popularity sort.

## 3. Repo state

CONFIRMED — Repository check returned the following branch, log and directory names. Baseline `git status --short` returned no changes.

```text
> git branch --show-current
develop
> git log --oneline -10
0ea343a Merge pull request #7 from AyaaOmran/feature/identity-entities
03ec6f5 Merge pull request #6 from infra/typeorm-migration-cli
a68df4a fix(test): make migration suite pass without local .env
5255fdb Merge pull request #5 from typeorm-migration-cli
ccce5ac feat(database): implement TypeORM migration CLI infrastructure
91252cb docs(api): auto-confirm orders on payment and restrict confirmed cancellation to admins
4c5bd36 Merge pull request #4 from AyaaOmran/fix/system-architecture
4bd3db3 docs: sync architecture package with Arabic v2 spec
9611c6c Merge pull request #3 from AyaaOmran/fix/system-architecture
8311996 added socket io and other significant skills and ruls
> Get-ChildItem src -Name
common
config
database
modules
app.controller.spec.ts
app.controller.ts
app.module.ts
app.service.ts
main.ts
> Get-ChildItem src/common -Name
filters
```

CONFIRMED — `package.json § scripts` was read with `(Get-Content -Raw package.json | ConvertFrom-Json).scripts | ConvertTo-Json`. The exact Developer 2 run commands are in §8. The baseline scripts command returned:

<details><summary>package.json scripts command output</summary>

```json
{
    "build":  "nest build",
    "deploy":  "nest deploy",
    "format":  "prettier --write \"src/**/*.ts\" \"test/**/*.ts\"",
    "start":  "nest start",
    "start:dev":  "nest start --watch",
    "start:debug":  "nest start --debug --watch",
    "start:prod":  "node dist/main",
    "lint":  "oxlint --type-aware src/ test/",
    "api:lint":  "redocly lint",
    "test":  "vitest run",
    "test:watch":  "vitest",
    "test:cov":  "vitest run --coverage",
    "test:debug":  "vitest --inspect-brk --no-file-parallelism",
    "test:e2e":  "vitest run --config ./vitest.config.e2e.ts",
    "test:migrations":  "cross-env NODE_ENV=test vitest run test/database/migrations.spec.ts",
    "db:migration:create":  "node --import tsx ./node_modules/typeorm/cli.js migration:create",
    "db:migration:generate":  "node --import tsx ./node_modules/typeorm/cli.js migration:generate -d src/database/data-source.ts",
    "db:migration:show":  "node --import tsx ./node_modules/typeorm/cli.js migration:show -d src/database/data-source.ts",
    "db:migration:run":  "node --import tsx ./node_modules/typeorm/cli.js migration:run -d src/database/data-source.ts",
    "db:migration:revert":  "node --import tsx ./node_modules/typeorm/cli.js migration:revert -d src/database/data-source.ts",
    "db:migration:check":  "node --import tsx ./node_modules/typeorm/cli.js migration:generate src/database/migrations/.drift-check -d src/database/data-source.ts --check",
    "db:test:migration:show":  "cross-env NODE_ENV=test node --import tsx ./node_modules/typeorm/cli.js migration:show -d src/database/data-source.ts",
    "db:test:migration:run":  "cross-env NODE_ENV=test node --import tsx ./node_modules/typeorm/cli.js migration:run -d src/database/data-source.ts",
    "db:test:migration:check":  "cross-env NODE_ENV=test node --import tsx ./node_modules/typeorm/cli.js migration:generate src/database/migrations/.drift-check -d src/database/data-source.ts --check",
    "db:migration:show:prod":  "cross-env NODE_ENV=production node ./node_modules/typeorm/cli.js migration:show -d dist/database/data-source.js",
    "db:migration:run:prod":  "cross-env NODE_ENV=production node ./node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js"
}
```

</details>

| Piece | Baseline evidence |
|---|---|
| Auth and permissions | CONFIRMED — No implemented auth guard, `@Public()`, permission guard or permission decorator in `src`. `Permission` and `UserPermission` are registered and the seed migration exists. `src/modules/identity/identity.module.ts § IdentityModule`, `src/database/migrations/1795972489757-SeedPermissions.ts § SeedPermissions`, `src/app.module.ts § AppModule`. |
| Pagination and Arabic messages | CONFIRMED — No shared pagination helper or Arabic message catalog in `src`. Existing global validation and filter have English messages. `src/main.ts § bootstrap`, `src/common/filters/http-exception.filter.ts § HttpExceptionFilter`. |
| Activity log | CONFIRMED — `ActivityLog` and its migration exist. No logging service or exported writer. `src/modules/identity/identity.module.ts § IdentityModule`, `src/modules/identity/entities/activity-log.entity.ts § ActivityLog`. |
| Storage, Redis and BullMQ | CONFIRMED — No storage port or Redis/BullMQ registration in `src`. `@nestjs/bullmq`, `bullmq` and `ioredis` are in `package.json § dependencies`. `src/app.module.ts § AppModule`; intended ownership in `docs/architecture/MODULES.md § Modules`. |
| Settings and orders | CONFIRMED — `SystemSetting` is registered under Identity. `system_settings` is created but the singleton INSERT and exported settings reader were absent in the scanned migrations and source. No `Order`, `OrderItem` or `Subscription` entity. `src/modules/identity/entities/system-setting.entity.ts § SystemSetting`, `src/modules/identity/identity.module.ts § IdentityModule`, `src/database/migrations/1795972486411-CreateIdentityTables.ts § up`, `docs/database/DATABASE_DESIGN.md § Seed data`. |

## 4. Feature inventory

CONFIRMED — **40 Swagger 3.0.0 operations**. Every method below matches the assignment. B implements its three public operations once even though the catalog feature doc also lists them. F owns the aggregate calculation and integration with existing responses, which adds zero operations. Source for all entries is `docs/api/swagger.yaml § paths` at the displayed paths.

| ID | Count | Verified operations and exact Swagger permission metadata | Conflicts / gaps |
|---|---:|---|---|
| A | 8 | Public GET `/categories`, `/seasons`. GET `/admin/categories`, `/admin/seasons`: OR of `products.view`, `products.create_edit`. POST both and PUT `/admin/categories/{categoryId}`, `/admin/seasons/{seasonId}`: `products.create_edit`. | U1, U2, U3 |
| B | 15 | Public GET `/grandmas`, `/grandmas/{grandmaId}`, `/voice-messages/{voiceMessageUuid}`. `grandmas.view`: GET `/admin/grandmas`, `/admin/grandmas/{grandmaId}`, `/admin/grandmas/{grandmaId}/recipes`, `/admin/grandmas/{grandmaId}/voice-messages`. `grandmas.create_edit`: POST `/admin/grandmas`, PUT `/admin/grandmas/{grandmaId}`, POST its `/recipes` and `/voice-messages` subpaths, PUT and DELETE `/admin/recipes/{recipeId}`, PUT `/admin/voice-messages/{voiceMessageId}`. `grandmas.set_of_month`: PUT `/admin/grandmas/{grandmaId}/grandma-of-month`. | U2, U4, U5, U6, U9 |
| C | 6 | `products.view`: GET `/admin/products`, GET `/admin/products/{productId}`. `products.create_edit`: POST `/admin/products`, PUT `/admin/products/{productId}`, POST `/admin/products/{productId}/images`, DELETE `/admin/products/{productId}/images/{imageId}`. | U7, U8, U9 |
| D | 3 | Public GET `/products`, `/products/{productId}`, `/settings/public`. No function keys. | U5, U10, U11 |
| E | 7 | Public GET `/subscription-plans`, `/subscription-plans/{planId}`. `subscriptions.view`: GET `/admin/subscription-plans`, `/admin/subscription-plans/{planId}`. `subscriptions.manage_plans`: POST collection, PUT and DELETE detail. | U6, U13 |
| F | 1 | Authenticated customer POST `/orders/{orderId}/review`. Ownership check, no function key. `Grandma.avg_rating` and `Product.rating_avg` project into existing B/D responses. | U5, U14 |

| ID | Evidence and disposition |
|---|---|
| U1 | PARTIAL — User approved the Swagger OR metadata, and the feature document reflects it. Swagger's descriptions still refer to nonexistent `products` and `categories` keys. Real guard enforcement and testing remain under G1. `docs/features/categories-and-seasons.md § 3–4`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Route to key mapping`, `docs/api/swagger.yaml § /admin/categories, /admin/seasons`. |
| U2 | UNRESOLVED — ADR-022 does not list admin seasons, recipes or voice messages as exemptions, but Swagger declares bare arrays with no page parameters. Categories are on the allow-list. Keep the current contract shape in draft DTOs and hold the affected list verification. `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`, `docs/api/swagger.yaml § /admin/seasons, /admin/grandmas/{grandmaId}/recipes, /admin/grandmas/{grandmaId}/voice-messages`. |
| U3 | PARTIAL — The three initial categories use an explicit reference seed and the local date provider uses the approved `Asia/Damascus` default. The seed uses editable names as keys; the shared timezone interface, fixed ordering, and physical string widths remain open. `docs/features/categories-and-seasons.md § 5, 9, 19`, `docs/database/DATABASE_MIGRATIONS.md § Seeding`, `docs/product/BUSINESS_LOGIC.md § Catalog rules`, `docs/api/swagger.yaml § CategoryInput, SeasonInput, /seasons`. |
| U4 | UNRESOLVED — `GET /grandmas` describes exposing `unavailable` and `active`; catalog and business logic say active only. Detail eligibility for unavailable is unspecified. The feature mentions a 409 on grandma deletion while Swagger explicitly has no DELETE. Keep deletion out of scope. `docs/api/swagger.yaml § /grandmas, /grandmas/{grandmaId}, /admin/grandmas/{grandmaId}`, `docs/features/catalog.md § 5`, `docs/product/BUSINESS_LOGIC.md § Catalog rules`, `docs/features/grandmas.md § 14`. |
| U5 | UNRESOLVED — Swagger describes `Grandma.avg_rating` as computed from her products' reviews, while ADR-018 and feature docs compute from her delivered orders. Product schema agrees with ADR-018. Names and types can be drafted, but hold rated response verification and agree how to wire aggregate reads without a module cycle. Confirm pre-integration handling of optional ratings before publishing intermediate routes. `docs/api/swagger.yaml § Grandma, Product`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`, `docs/features/reviews.md § 5`, `docs/architecture/MODULES.md § Dependency direction`. |
| U6 | UNRESOLVED — Swagger PUT grandma carries `grandmas.create_edit` and accepts status. Permissions require `grandmas.change_status` for changes. Swagger M-20 leaves the effect of unavailable grandma on plans and subscriptions open. Decide field-level integration and plan visibility, keeping existing orders outside this change. `docs/api/swagger.yaml § GrandmaInput, /admin/grandmas/{grandmaId}`, `docs/features/grandmas.md § 4–5`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Route to key mapping`. |
| U7 | UNRESOLVED — Q7 leaves cooked-food identification open and Swagger M-23 also raises identification of Boxes. Box subtype is documented, but any special category linkage is unresolved. `Category.allows_shipping` is a documented proposal requiring approval. Product/box deletion statements do not add a route. `docs/planning/OPEN_QUESTIONS.md § Q7`, `docs/api/swagger.yaml § /admin/categories, /admin/products, /admin/products/{productId}, Box`, `docs/features/products-and-boxes.md § 14`. |
| U8 | UNRESOLVED — Product writes declare `products.create_edit`, take price, stock, availability-related and publish inputs, and prose mentions `boxes_gifts`. The permission catalogue has no `boxes_gifts` and requires `products.manage_price_stock` and `products.manage_availability_publish` for their fields. Confirm how to enforce the field permissions on create and update. `docs/api/swagger.yaml § /admin/products, /admin/products/{productId}, ProductInput`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Permission catalogue, Route to key mapping`. |
| U9 | PARTIAL — ADR-026 selects S3 for production, local disk for development, and MP3/M4A up to 20 MiB. Swagger now specifies `POST /admin/uploads/audio`, `GET /admin/voice-messages/{voiceMessageId}/qr`, and computed `VoiceMessage.public_url`; the original B inventory lists neither new route. Storage and QR implementation ownership, exact port signatures, and the public website origin remain unresolved. `docs/api/swagger.yaml § /admin/uploads/audio, /admin/voice-messages/{voiceMessageId}/qr, VoiceMessage`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-026`, `docs/features/grandmas.md § 19`. |
| U10 | UNRESOLVED — `most_ordered` is a documented sort without a metric or status scope in the read sources. The hidden-category rule explicitly addresses lists, and public detail eligibility for hidden-category products needs confirmation. `docs/api/swagger.yaml § /products, /products/{productId}`, `docs/features/categories-and-seasons.md § 13`, `docs/features/catalog.md § 5, 9, 13`, `originals/Monet_AlJaddat_Complete_Merged_Spec_v2.md § 3.2`. |
| U11 | UNRESOLVED — Settings summary mentions language. `PublicSettings` and database design expose exactly `platform_name` and `currency`. The singleton seed/read interface is missing at baseline. Global validation, fallback errors and generic Swagger examples contain English text, in conflict with the Arabic-only API rule. Hold shared localization and end-to-end closure pending agreement. `docs/api/swagger.yaml § /settings/public, PublicSettings, responses`, `docs/database/DATABASE_DESIGN.md § Columns added to existing tables, Seed data`, `.cursor/rules/api.mdc § API`, `src/main.ts § bootstrap`, `src/common/filters/http-exception.filter.ts § HttpExceptionFilter`. |
| U12 | RESOLVED — `subscription_plans.box_id` → `boxes.product_id` (`NOT NULL`). Plan `price` is independent of the box catalog price. Contents derive from the linked box's `box_items`; no `SubscriptionPlanItem` table. `SubscriptionsModule` composition (G10) is engineering coordination and does not block plan schema. `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-027`, `docs/database/DATABASE_DESIGN.md § SubscriptionPlan`, `docs/api/swagger.yaml § SubscriptionPlan, SubscriptionPlanInput`. |
| U13 | UNRESOLVED — Swagger requires 409 for plan deletion while subscriptions reference it. `Subscription.plan_id` is documented but unmigrated. Approve deferred registration for DELETE until Developer 3 owns and lands referential enforcement. `docs/api/swagger.yaml § DELETE /admin/subscription-plans/{planId}`, `originals/Monat_AlJaddat_ERD_v2.md § 1.4`. |
| U14 | UNRESOLVED — Review's order FK target is absent. Reviews doc specifies `REVIEW_ALREADY_EXISTS` and `ORDER_NOT_DELIVERED`; Swagger uses generic `Conflict` with example code `CONFLICT`. ADR-018 supplies the review model but no service signature or HTTP code mapping. Hold contract closure. `docs/features/reviews.md § 7, 13–14`, `docs/api/swagger.yaml § /orders/{orderId}/review, Conflict`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`. |

## 5. Dependency map

INDEPENDENT work can be verified with its own fixtures. PARTIAL rows identify the work to do now and the later integration. BLOCKED applies only to the named deliverable. Use the pending IDs below when Terra first opens a tracker row. Close each row after its listed phase and affected verification pass.

| Pending ID and class | Exact interface or contract needed, owner, baseline | Work now and closure |
|---|---|---|
| G1 PARTIAL | Developer 1 — global bearer auth registered as Nest `APP_GUARD`, documented `@Public()`, admin permission guard and metadata decorator supporting OR, Super Admin bypass and field-level permission checks, authenticated ID and role. Guard/decorator symbols and actor accessor unresolved. Absent. `.cursor/skills/nestjs-universe/SKILL.md § Invariants`, `references/auth-and-security.md § Auth`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Roles, Route to key mapping`. | DERIVED — A/B/C/E P3 prepare unregistered admin controllers, permission metadata assertions and test doubles as applicable. F P3 prepares the customer controller. Wait for real guards before registering any protected controller. A/B/D/E public routes proceed and adopt `@Public()` when available. Close in affected P3 and P4. |
| G2 PARTIAL | Developer 1 — transactional writer for existing `ActivityLog`: `user_id`, `action`, `entity_type`, `entity_id`, `occurred_at`. Exported symbol/signature unresolved. Entity exists, writer absent. `src/modules/identity/entities/activity-log.entity.ts § ActivityLog`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Activity log`, `docs/architecture/MODULES.md § Modules`. | PROPOSED — A/B/C/E P2 use a minimal module-local injectable boundary and test double for logging contract tests. Production writes wait for the owning writer and transaction handoff. Swap the adapter and verify successful mutations and rollback in P3/P4. No Identity repository access. |
| G3 PARTIAL | Shared — pagination inputs `page`, `limit` and output `data`, `meta.page`, `meta.limit`, `meta.total`, `meta.total_pages`. Helper name/signature unresolved. Absent. `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`. | PROPOSED — A/B/C/D/E P2–P4 use a minimal module-local mapper/query logic. Reconcile with the shared helper when it merges and retest parity in P4 or P5. |
| G4 PARTIAL | Shared — Arabic `error.message` and validation detail messages with technical codes and `request_id`; message catalog export/signature unresolved. Absent. `.cursor/rules/api.mdc § API`, `docs/api/swagger.yaml § ErrorResponse, ErrorDetail`, `src/main.ts § bootstrap`, `src/common/filters/http-exception.filter.ts § HttpExceptionFilter`. | PROPOSED — A–F P3 write local Arabic messages for DTOs and known service failures. Shared validation envelope and guard/fallback translations wait for the shared change. Replace local entries where a shared equivalent lands and verify in P4. |
| G5 PARTIAL | Shared — storage port producing audio and image URLs, development local disk documented. No symbol or signature fixed, and no existing port. `docs/architecture/MODULES.md § Modules`, `docs/features/grandmas.md § 9, 19`, `docs/features/products-and-boxes.md § 10, 19`, `docs/planning/OPEN_QUESTIONS.md § Q3, Q8`. | PROPOSED — B/C P2–P3 can implement JSON URL metadata and use module-local fake storage for isolated tests, or a local disk adapter for the approved development path. Replace with StorageModule port after U9 decisions. B/C P4 closes approved media handling. Production upload deliverable is BLOCKED pending policy and contract. |
| G6 PARTIAL | Developer 1 — existing `SystemSetting.id = 1`, `platform_name`, `currency`; seed plus exported Identity settings read method, name/signature unresolved. Entity exists, seed and reader absent. `src/modules/identity/entities/system-setting.entity.ts § SystemSetting`, `docs/database/DATABASE_DESIGN.md § Seed data`, `docs/api/swagger.yaml § PublicSettings`. | DERIVED — D P2–P3 prepare public mapping, controller and mocked read contract. Register settings handler after the reader and seed land, verify physical seed and projection in D P4. |
| G7 PARTIAL | Developer 3 — `Subscription.plan_id` referencing `SubscriptionPlan.id`, with deletion of referenced plans refused. `Subscription` absent. `originals/Monat_AlJaddat_ERD_v2.md § 1.4`, `docs/api/swagger.yaml § DELETE /admin/subscription-plans/{planId}`. | DERIVED — E P2–P3 prepare DELETE behavior and tests. Gate DELETE separately from other plan routes. Close with real FK and 409 test in E P4. |
| G8 PARTIAL | Developer 3 — `Order.id`, `customer_id`, `grandma_id`, `status`; `OrderItem.order_id`, `product_id`. Orders service signature and ownership/aggregate read contracts unresolved. Entities absent. `originals/Monat_AlJaddat_ERD_v2.md § 1.3`, `docs/database/DATABASE_DESIGN.md § Order, Review`, `docs/architecture/MODULES.md § Dependency direction`. | PROPOSED — F P1 may build the review table without its FK only after approval. F P2–P3 prepare validation, policy and contract tests with fixtures. Real order-customer lookup and FK wait for `Order`; aggregates and popularity wait for query contracts. Close F P1/P4, B/D P4 after F integration. D popularity remains BLOCKED on U10 in addition to the data interface. |
| G9 PARTIAL | Developer 2/shared — `Category.id`, optional `Season.id` (A), `Grandma.id` and optional `VoiceMessage.id` (B), `Product.id` and `Box.product_id` (C), F's order-derived rating reads. These entities/services are absent. `originals/Monat_AlJaddat_ERD_v2.md § 1.2, 1.4`, `docs/product/FEATURE_CATALOG.md § Feature catalog`, `docs/architecture/MODULES.md § Modules, Dependency direction`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`. | DERIVED — A/B independent schema first, C P1 uses A/B keys, E P1 uses A/B/C, D P2 uses A/B/C read data. Base projections and fixtures precede F. Integrate ratings once the query boundary is agreed. Close at dependent P1 or P4. |
| G10 PARTIAL | Shared with Developer 3 — one `SubscriptionsModule` composition and `AppModule` registration for plans and subscriptions. Module ownership and import boundaries are an engineering coordination decision (ADR-027); they do not block the `subscription_plans` schema. Module absent. `docs/architecture/MODULES.md § Modules, Dependency direction`. | DERIVED — E P1/P2 can prepare plan-only code and fixtures independently of G10. Agree module registration with Developer 3 before E P3 so neither side duplicates module wiring or repositories. Verify both callers in E P4. |

## 6. Interfaces Developer 2 provides

| Accountable feature | Consumer and contract |
|---|---|
| C | CONFIRMED purpose, UNRESOLVED signature — Developer 3 needs checkout product/box availability, sellable price/unit, channels, grandma and scheduling inputs, plus reserve/release in the order transaction with primary-key-order locks and `Order.inventory_held` idempotence. Catalog owns product persistence. Order owns orchestration and transaction lifetime. `docs/product/BUSINESS_LOGIC.md § Checkout validation, Inventory`, `docs/database/DATABASE_DESIGN.md § Stock transaction`, `docs/architecture/MODULES.md § Modules, Dependency direction`. |
| A/B/C | DERIVED — Developer 1 may need category/product and Grandma display data and admin scope for report read models. The feature catalog sources reports from orders/subscriptions and dues uses grandma/order references, so confirm which Dev2 reads are actually needed. Any read service signature is UNRESOLVED. `docs/product/FEATURE_CATALOG.md § Feature catalog`, `docs/product/BUSINESS_LOGIC.md § Commission report`, `docs/architecture/MODULES.md § Modules`. |
| E | CONFIRMED purpose, UNRESOLVED signature — Developer 3 needs active plan lookup and price/delivery count/type for subscription snapshots and scheduling. Price excludes delivery fees, and Season is optional grouping. `docs/features/subscriptions.md § 5, 9, 13`, `docs/product/BUSINESS_LOGIC.md § Subscription dates`, `docs/api/swagger.yaml § SubscriptionPlan`. |
| F | CONFIRMED purpose, UNRESOLVED signature — B/D consume `avg_rating` and `rating_avg` without storing them. Share with Developer 1/3 only if a documented consumer is identified or agreed. `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`, `docs/architecture/MODULES.md § Dependency direction`. |

## 7. Work order

1. **A — Start now.** DERIVED — Category and Season are independent schema and public reference reads, and unblock C and optional E grouping. Admin exposure waits on G1/G2; the admin season list follows the Swagger array as directed by the user. `docs/product/FEATURE_CATALOG.md § Feature catalog`, `docs/features/categories-and-seasons.md § 5, 7`.
2. **B.** DERIVED — Grandma and VoiceMessage keys unblock products, boxes and plans. Profile/recipe work can proceed while media, visibility, guard and aggregate work waits. `docs/features/products-and-boxes.md § 7`, `docs/features/subscriptions.md § 7`, `docs/api/swagger.yaml § Box, SubscriptionPlanInput`.
3. **C.** DERIVED — Product/box schema unblocks Developer 3 checkout, D reads and E box links. Shipping identification, permission integration and media wait. `docs/product/FEATURE_CATALOG.md § Feature catalog`, `docs/product/BUSINESS_LOGIC.md § Checkout validation, Inventory`.
4. **E.** DERIVED — Plan schema unblocks Developer 3's inbound `Subscription.plan_id`; independent plan work starts once the A/B/C keys are available. DELETE and shared module integration have separate gates. `originals/Monat_AlJaddat_ERD_v2.md § 1.4`, `docs/features/subscriptions.md § 7, 13`.
5. **D.** Start with seeded public settings and the base public product reads. Finish product ranking and rating after the documented decisions and data dependencies. See the [Feature D implementation plan](DEV2-PUBLIC-CATALOG.plan.md).
6. **F.** DERIVED — Orders depend on C, and real review writes and aggregate verification depend on Orders. Prepare DTO, policy and fixtures whenever available; finish real integration once G8 lands. `docs/product/FEATURE_CATALOG.md § Feature catalog`, `docs/features/reviews.md § 5, 7, 16`.

## 8. Per-feature phases

**Command key.** CONFIRMED — run the exact commands below in the phases that cite each key. Use a disposable configured PostgreSQL test DB for migration and integration gates. When other developers' migrations are present, verify the intended migration is the last applied before reverting. Reapply after verifying down. Record actual results and DB-backed tests executed. Drift-check exit behavior must be interpreted using the existing migration-suite assertions. `package.json § scripts`, `docs/database/DATABASE_MIGRATIONS.md § Validation gates, Migration tests, Rollback`.

| Key | Exact commands |
|---|---|
| M | `npm run test:migrations`, `npm run db:test:migration:show`, `npm run db:test:migration:run`, `npm run db:test:migration:check`, `npx cross-env NODE_ENV=test node --import tsx ./node_modules/typeorm/cli.js migration:revert -d src/database/data-source.ts`, then `npm run db:test:migration:run` and `npm run db:test:migration:check` again. |
| U | `npm run build`, `npm run lint`, `npm test`. |
| H | `npm run build`, `npm run api:lint`. |
| V | `npm test`, `npm run test:e2e`. |
| Close | Re-run U, H, V and M when migrations changed. |

**Phase conventions.** DERIVED — Exact endpoint methods and permissions are in §4. File paths below are proposed placements within documented owning modules. Each P5 records results in the named feature file, `docs/planning/IMPLEMENTATION_STATUS.md`, and `docs/planning/IMPLEMENTATION_PROGRESS.md`, then updates this roadmap's status and the pending tracker. A P5 exits only with the preceding phase gates and security review passed. A P3 prepares protected controllers before enabling them via G1. A P4 tests 401 and 403 on admin ops, 404 on detail/parent routes where specified, and ADR-022 pagination where specified. A public call should succeed without credentials under the production guard configuration. `AGENTS.md § Invariants`, `docs/architecture/MODULES.md § Controllers`, `.cursor/rules/testing.mdc § Testing`, `docs/api/swagger.yaml § paths`.

### A — Categories and seasons

**P1 Schema — INDEPENDENT for base tables; PARTIAL for seed and any approved Q7 delta.** DERIVED — Catalog owns `categories` (`id` integer PK, `name` string unique and required, `status` `active|hidden`, `created_at`, `updated_at` timestamptz) and `seasons` (`id` integer PK, `name` string required, `start_date`, `end_date` date, `created_at`, `updated_at` timestamptz). Require ordered dates as a DB check backed by feature validation. Season has no status column. The unique category name constraint is the documented index requirement. Extra indexes and physical string widths beyond source decisions are for review. Add one new migration with up and down, dropping these objects in reverse creation order. No external FK. Expected files `src/modules/catalog/entities/category.entity.ts`, `src/modules/catalog/entities/season.entity.ts`, new `src/database/migrations/*`. Supports all A routes. Exit M plus SQL assertions for unique names, invalid date order and no season status column. Open U3 for seed mechanism/physical name width if needed; U7 is a separate possible fix-forward migration. `originals/Monat_AlJaddat_ERD_v2.md § 1.2`, `docs/database/DATABASE_DESIGN.md § Types and integrity`, `docs/features/categories-and-seasons.md § 5, 9, 19`.

**P2 Domain — INDEPENDENT for rules; PARTIAL for stable ordering/clock, logging and pagination sharing.** DERIVED — Add the Catalog-owned category and season services and repository wiring in `src/modules/catalog/catalog.module.ts`. Public categories filter active, admin list includes hidden, writes catch duplicate names and update status. Season status/filter derive from dates; test upcoming, active, ended and equal dates with an explicit test clock. Use approved clock and fixed sort once agreed. Hide category from product lists via D, with no mutation of product rows prescribed. Audit successful POST/PUT through G2. Unit cases `listActiveCategoriesOmitsHidden`, `classifiesSeasonFromDates`, `rejectsEndBeforeStart`, `listsSeasonsByComputedStatus`. Exit U with rules exercised and G2–G4/U3 tracked. `docs/features/categories-and-seasons.md § 5, 9–11, 13`, `docs/product/BUSINESS_LOGIC.md § Catalog rules`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Activity log`.

**P3 HTTP — INDEPENDENT for public DTO/mapping; PARTIAL for protected registration and contract decisions.** CONFIRMED — Prepare separate public and admin category/season controllers and DTOs under `src/modules/catalog/` so admin registration can wait. Public `GET /categories` returns active `Category[]`, ADR-022 categories exemption, 200. Public `GET /seasons` returns `SeasonPage`, optional `status` `upcoming|active|ended`, `page` ≥ 1, default `limit=20`, `1..100`, 200/422. Out-of-range pages return empty data with correct meta, empty total yields `total_pages=0`. Apply deterministic tie-breaker for agreed sort (`id ASC` for name or `id DESC` for time). Admin GET categories is an allow-listed `CategoryAdmin[]`; GET seasons returns `SeasonAdmin[]` as directed by the user. Both GETs 200/401/403, OR of `products.view` and `products.create_edit` as declared. Both POSTs 201 and both PUTs 200, using `products.create_edit`. POST and PUT use CategoryInput (required name 1–100 and status) or SeasonInput (required name 1–100 and ISO dates), reject extra fields. Writes have 401 `UNAUTHORIZED`, 403 `FORBIDDEN`, 422 `VALIDATION_ERROR`; PUT adds 404 `NOT_FOUND`. Category writes map uniqueness to 409 `CONFLICT`; no additional category-specific code specified. Map approved Arabic messages into `ErrorResponse` with `request_id`; retain technical keys. Add Swagger route metadata and enable only public authored routes while G1 is open. Exit H, response and DTO contract assertions for all eight ops. Open/close G1–G4 and U1–U3 against the accepted contract. `docs/api/swagger.yaml § /categories, /seasons, /admin/categories, /admin/categories/{categoryId}, /admin/seasons, /admin/seasons/{seasonId}, CategoryInput, SeasonInput, responses`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`.

**P4 Tests — INDEPENDENT for public/base integration; PARTIAL for full authenticated E2E.** DERIVED — Vitest service/entity coverage and E2E specs in `src/modules/catalog/**/*.spec.ts` and `test/**`. Cases `publicCategoriesOmitHidden`, `categoryNameConflictOnCreateAndUpdate`, `seasonsRejectInvalidPageAndLimit`, `seasonsReturnEmptyOutOfRangePageWithMeta`, `seasonsStableTieBreak`, `seasonStatusChangesAtApprovedBoundaries`, `sameDaySeasonIsValid`, `adminRoutesRejectMissingCredentials`, `adminReferenceReadsHonorPermissionOr`, `adminWritesRejectReadOnlyPermission`, `adminUpdatesMissingIdReturn404`, `adminMutationWritesActivityLog`. Check Arabic errors and the approved admin season shape after U2. Exit V and keep G1/G2/G4/U1–U3 open until verified. Hiding products from public lists is verified in D P4. `docs/features/categories-and-seasons.md § 13, 15–16`, `docs/api/swagger.yaml § A paths and responses`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Activity log`.

**P5 Close — PARTIAL until open A gates close.** CONFIRMED — All A operations, A feature doc and the shared planning records. Exit Close, enforce admin guard/audit and Arabic errors, record U7 independently unless approved as part of A. `AGENTS.md § Invariants`, `docs/features/categories-and-seasons.md § 10, 15–18`.

**Current handoff — In Progress.** CONFIRMED — P1 schema and independent P2–P5 work are recorded in `docs/features/categories-and-seasons.md § 18–19` and `docs/planning/IMPLEMENTATION_PROGRESS.md § Categories and seasons: public season timezone`. Public categories and seasons are registered; admin controllers remain unregistered. Open integrations are G1, G2, G3, G4 and U3 in `docs/planning/DEV2-PENDING.md`. The most recent PostgreSQL-backed run passed 41 tests with 10 TODO and 11 E2E tests with 3 TODO. The category seed uses editable names, and the existing category/season Swagger read descriptions still contain stale permission wording. Work is on `feature/categories-and-seasons`; check Git status before starting another branch.

### B — Grandmas, recipes and voice

**Baseline update — `develop` at `d535b09`.** CONFIRMED — The original 15 B operations are still present. Swagger now additionally documents audio upload (`grandmas.create_edit`) and voice QR download (`grandmas.view`), plus required computed `public_url`. ADR-026 requires no QR or public URL column. These are beyond the original endpoint assignment; ownership and implementation scope need confirmation. P1 remains limited to `Grandma`, `Recipe`, and `VoiceMessage`. `docs/api/swagger.yaml § /admin/uploads/audio, /admin/voice-messages/{voiceMessageId}/qr, VoiceMessage`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-026`, `docs/architecture/MODULES.md § Modules`.

| Phase | Deliverables, endpoint scope, files and exit |
|---|---|
| P1 | INDEPENDENT. DERIVED — `GrandmasModule` entities under `src/modules/grandmas/**` and a reversible migration for `grandmas`, `recipes`, `voice_messages`. Grandma precedes recipe/voice FKs; integer IDs, unique voice UUID, partial unique index on true `is_grandma_of_month`; down drops children first. Exit M including unique index assertions. All B routes. `originals/Monat_AlJaddat_ERD_v2.md § 1.2, 3.1`, `docs/features/grandmas.md § 7, 9, 11`. |
| P2 | INDEPENDENT for profile/recipe/UUID rules; PARTIAL for voice storage, audit, ratings and public visibility. DERIVED — Grandmas services/module and unit specs: transactional month switch, recipe CRUD, server UUID and active voice lookup, omission of private DTO fields, status business rules. Base profile/recipe queries and QR fixtures proceed; G2–G5/U4–U6/U9 track withheld work. Exit U. All B routes. `docs/features/grandmas.md § 5, 9–16, 19`, `docs/features/catalog.md § 5, 10`. |
| P3 | INDEPENDENT for DTOs/QR; PARTIAL for registration, field-level status permission, admin list slicing and public profiles. DERIVED — Controllers and Swagger DTOs under `src/modules/grandmas/**` for B's 15 ops. Admin/public grandma lists use page params. Recipe/voice lists use current Swagger shape under U2. QR must 404 on invalid, unknown or inactive UUID. Track G1/G2/G4/G5/G9 and U2/U4–U6/U9. Exit H and contract tests. `docs/api/swagger.yaml § B paths, GrandmaInput, GrandmaDetail, VoiceMessagePublic`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`. |
| P4 | PARTIAL. DERIVED — `src/modules/grandmas/**/*.spec.ts`, `test/**`: unique grandma-of-month including competing writes, permissions incl. status, private field omission, parent 404s, QR isolation, stable pagination, aggregate after F. Exit V. Close G1–G5/G9 and B-specific U2/U4–U6/U9 after integration. `docs/features/grandmas.md § 10, 13, 15–16`, `docs/features/catalog.md § 16`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018, ADR-022`. |
| P5 | PARTIAL. CONFIRMED — Close all 15 operations and B planning records after security review and Close. Re-check merged G1–G5, F aggregate boundary, and any revised visibility, permission or storage contract before starting affected phases. `docs/features/grandmas.md § 15–19`, `AGENTS.md § Invariants`. |

### C — Admin products and boxes

| Phase | Deliverables, endpoint scope, files and exit |
|---|---|
| P1 | INDEPENDENT of Developers 1/3 once A/B P1 land. DERIVED — Catalog entities and reversible migration for `products`, `product_images`, `boxes`, `box_items`; indexed `(grandma_id, category_id, status)`, base FKs to A/B, box shared product PK, documented made-to-order check and numeric stock/price types. Create parents first, drop children first. Supports all C routes. Exit M. G9 closes for schema. `docs/database/DATABASE_DESIGN.md § Constraint changes, Types and integrity`, `originals/Monat_AlJaddat_ERD_v2.md § 1.2, 3.1–3.2`, `docs/features/products-and-boxes.md § 11`. |
| P2 | INDEPENDENT for base writes, readiness, scheduling, independent box stock and same-grandma voice constraint; PARTIAL for cooked-food identification, media and audit. DERIVED — Catalog services/unit specs for reads, writes and image metadata, and coordinate the Developer 3 checkout/stock boundary in §6. Validate shippable contents independently, withhold unresolved shipping cases (U7) and use G2/G5 per §5. Exit U. `docs/product/BUSINESS_LOGIC.md § Catalog rules, Inventory`, `docs/features/products-and-boxes.md § 5, 9–10`, `docs/api/swagger.yaml § /admin/products`. |
| P3 | PARTIAL. DERIVED — For all six ops, prepare Catalog admin controllers and DTOs, root list pagination, field-permission tests, and JSON image URL DTO. Register after G1/G2 and confirm U7–U9 where applicable. Exit H and contract tests. `docs/api/swagger.yaml § C paths, ProductInput, ProductImageInput`, `docs/features/products-and-boxes.md § 4, 10`. |
| P4 | PARTIAL. DERIVED — Catalog specs and `test/**` cover cooked-food shipping rejection and shippable box contents, price/stock and availability field permissions, validation, image parent 404 and 204 deletion without product removal. Exit V; close G1–G5 and U7–U9 after relevant guards, contract, and storage checks. `docs/features/products-and-boxes.md § 9–16`, `docs/api/swagger.yaml § C paths`. |
| P5 | PARTIAL. CONFIRMED — Security review and Close for all C operations and planning records. Re-check category/voice keys, Q7 decision, guard and storage merge, and stock handoff before starting those phases. `docs/features/products-and-boxes.md § 15–19`, `AGENTS.md § Invariants`. |

### E — Subscription plans

| Phase | Deliverables, endpoint scope, files and exit |
|---|---|
| P1 | PARTIAL. DERIVED — `subscription_plans` under `src/modules/subscriptions/**`. After A/B/C P1, create independent plan schema and reversible migration with documented Grandma and optional Season links, mandatory `box_id` FK to `boxes.product_id`, positive duration/delivery count and numeric plan price. Exit M. All E routes. Track G9/G10. `originals/Monat_AlJaddat_ERD_v2.md § 1.4`, `docs/api/swagger.yaml § SubscriptionPlanInput`, `docs/database/DATABASE_DESIGN.md § SubscriptionPlan, Types and integrity`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-027`. |
| P2 | INDEPENDENT for plan reads/base writes after schema; PARTIAL for checkout service name, visibility, box semantics, audit and DELETE. DERIVED — Plan services/unit specs for type/availability filters, positive count, box of same grandma, available-only public lookup, plan price excluding zone fees; simulate reference restriction in tests. Leave actual subscription lookup/payment jobs to Developer 3. Exit U. Track G2/G3/G7/G10 and U6/U13. `docs/features/subscriptions.md § 3, 5, 9, 13`, `docs/api/swagger.yaml § SubscriptionPlanInput, /admin/subscription-plans/{planId}`. |
| P3 | INDEPENDENT for public mapping; PARTIAL for shared registration and protected HTTP. DERIVED — Plan controllers and DTOs for all seven ops. List endpoints paginate. Enable admin writes after G1/G2 and shared module G10; hold DELETE until G7 and approval U13. Exit H. `docs/api/swagger.yaml § E paths`, `docs/architecture/MODULES.md § Modules`. |
| P4 | PARTIAL. DERIVED — Plan and `test/**` specs for plan visibility, season optionality, same-grandma box, counts, pagination, protected checks, and FK-backed delete 409 versus 204 for unreferenced plan. Exit V and close G1–G4/G7/G9/G10 and U6/U13 as applicable. `docs/api/swagger.yaml § E paths, SubscriptionPlanInput`, `docs/features/subscriptions.md § 9, 13`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022, ADR-027`. |
| P5 | PARTIAL. CONFIRMED — Close all E operations and planning records after security review and Close. Re-check actual module composition, box FK, guard registration, and merged `Subscription.plan_id` enforcement. Record plan slice only and leave full subscription verification to Developer 3. `docs/features/subscriptions.md § 2, 7, 16–18`, `AGENTS.md § Invariants`. |

### D — Public product catalog and settings

The [Feature D implementation plan](DEV2-PUBLIC-CATALOG.plan.md) defines the current phases and release gates. Follow the final testing phase in that plan and the Luna handoff rule in [AGENTS.md](../../../AGENTS.md).

### F — Reviews and aggregates

| Phase | Deliverables, endpoint scope, files and exit |
|---|---|
| P1 | PARTIAL. PROPOSED — `ReviewsModule` entity under `src/modules/reviews/**` and reversible migration for `reviews`, unique `order_id`, integer rating 1–5, optional comment limit and timestamps per ADR-018. Approval needed to migrate table first without order FK while G8 is absent. Add the FK in a new migration after `Order.id`, aligning entity metadata phase by phase. With one-step migration approval or if Order lands first, create table and FK together. Exit M; real write route waits for FK. `docs/database/DATABASE_DESIGN.md § Review`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`. |
| P2 | INDEPENDENT for policy tests; PARTIAL for committed writes and query reads. DERIVED — Reviews service/unit specs for delivered ownership gates, duplicates, publish-on-insert, one order weight per product and distinct orders for grandma rating; fixtures or mocked query boundary can verify the rules. Real order and item data waits on G8 and boundary agreement U5/U14. Exit U. `docs/features/reviews.md § 5, 9–16`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`. |
| P3 | PARTIAL. DERIVED — Customer controller and DTO under `src/modules/reviews/**`, create-review response mapper and B/D rating projections. Hold protected registration for G1, G8 and U14, and rated responses for U5. Honor order isolation with 404; validation 422; review-specific conflict mapping pending. Exit H. `docs/api/swagger.yaml § /orders/{orderId}/review, ReviewInput, Review, Grandma, Product`, `docs/features/reviews.md § 10, 13–14`. |
| P4 | PARTIAL. DERIVED — Reviews and `test/**` specs for review 401, foreign/missing 404, undelivered 409, racing duplicate 409, bounds/comment validation, commit and aggregate recalculation without duplicate product weight, no public comments. No admin 403 policy or pagination on the review POST. Exit V with real FK and B/D integration; close G1/G4/G8/G9 and U5/U14. `docs/features/reviews.md § 10, 13–16`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`. |
| P5 | PARTIAL. CONFIRMED — POST and both aggregates, F planning records plus closure of B/D rating pending items after Close and security review. Re-check merged Order/OrderItem identifiers and names, review FK, and auth accessor and query wiring before starting integrated phases. `docs/features/reviews.md § 15–18`, `docs/architecture/MODULES.md § Dependency direction`, `AGENTS.md § Invariants`. |

## 9. Migration map

| Order | Owner and schema operation |
|---|---|
| 1 | CONFIRMED — A Catalog: `categories`, `seasons`. Seed separately per U3; an approved Q7 column is a subsequent migration if the base is applied. `docs/features/categories-and-seasons.md § 7, 19`, `docs/planning/OPEN_QUESTIONS.md § Q7`. |
| 2 | CONFIRMED — B Grandmas: `grandmas`, then `recipes` and `voice_messages`. `originals/Monat_AlJaddat_ERD_v2.md § 1.2, 3.1`. |
| 3 | CONFIRMED — C Catalog: `products`, then `product_images` and `boxes`, then `box_items`. Needs A/B keys. Developer 3 can then add OrderItem's product FK. `originals/Monat_AlJaddat_ERD_v2.md § 1.2–1.3`. |
| 4 | DERIVED — E Subscriptions: `subscription_plans` after linked A/B/C tables, with mandatory `box_id` → `boxes.product_id` (ADR-027). Developer 3 adds the inbound `Subscription.plan_id` FK and delete enforcement on their side. `originals/Monat_AlJaddat_ERD_v2.md § 1.4`, `docs/api/swagger.yaml § SubscriptionPlanInput, DELETE /admin/subscription-plans/{planId}`, `docs/database/DATABASE_DESIGN.md § SubscriptionPlan`. |
| 5 | CONFIRMED — D owns no schema. Settings uses Developer 1's singleton migration. `docs/database/DATABASE_DESIGN.md § Seed data`, `docs/features/catalog.md § 2, 7`. |
| 6 | PROPOSED — F Reviews: `reviews`, then FK-later on `reviews.order_id` only if approved and Order is still absent. FK-later down drops only the FK; table down reverses its own indexes/constraints/table. If Order lands first, include FK in initial reversible migration. `docs/database/DATABASE_DESIGN.md § Review`, `docs/database/DATABASE_MIGRATIONS.md § Rollback`. |

DERIVED — Before merging, compare timestamps and target table names across all branches. Recreate or retimestamp only new, unapplied local work if needed. Ensure Developer 3's `OrderItem` and `Subscription` FKs follow C/E, F's FK follows Developer 3's `Order`, and D's settings E2E follows Developer 1's seed. Keep applied migrations immutable and drop dependent constraints before parents in rollback. `docs/database/DATABASE_MIGRATIONS.md § Rules, Validation gates, Rollback`; `docs/database/DATABASE_DESIGN.md § Review, Seed data`.

## 10. Shared-file changes

| Phase | File | Exact change |
|---|---|---|
| A P3 | `src/app.module.ts` | DERIVED — Add `import { CatalogModule } from './modules/catalog/catalog.module.js';` and its own `CatalogModule,` entry in `AppModule.imports`. C and D reuse it. `src/app.module.ts § AppModule`, `docs/architecture/MODULES.md § Modules`. |
| B P3 | `src/app.module.ts` | DERIVED — Add `import { GrandmasModule } from './modules/grandmas/grandmas.module.js';` and its own `GrandmasModule,` entry in `AppModule.imports`. `src/app.module.ts § AppModule`, `docs/architecture/MODULES.md § Modules`. |
| E P3 | `src/app.module.ts` | PROPOSED — If Developer 3 has not registered the agreed module, add `import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';` and its own `SubscriptionsModule,` entry in `AppModule.imports`. Use the merged registration when present. `src/app.module.ts § AppModule`, `docs/architecture/MODULES.md § Modules`. |
| F P3 | `src/app.module.ts` | DERIVED — Add `import { ReviewsModule } from './modules/reviews/reviews.module.js';` and its own `ReviewsModule,` entry in `AppModule.imports`. Keep protected controller disabled inside the feature module until ready. `src/app.module.ts § AppModule`, `docs/architecture/MODULES.md § Modules`. |
| All other phases | `src/app.module.ts` | CONFIRMED — None planned. Guard/bootstrap integration stays with Developer 1. `docs/architecture/MODULES.md § Modules`, `.cursor/skills/nestjs-universe/SKILL.md § Invariants`. |
| All phases | `src/main.ts`, `src/common/filters/http-exception.filter.ts` | PROPOSED — No Developer 2 edits. Shared G4 owner handles Arabic top-level validation, detail translation and fallback messages under U11, with regression coverage. `src/main.ts § bootstrap`, `src/common/filters/http-exception.filter.ts § HttpExceptionFilter`, `.cursor/rules/api.mdc § API`. |
| All phases | `src/database/database.config.ts`, `package.json` | CONFIRMED — None. Entity/migration discovery already uses extension-specific globs. Use existing scripts and package dependencies. `src/database/database.config.ts § discovery paths`, `package.json § scripts, dependencies`, `docs/database/DATABASE_MIGRATIONS.md § TypeScript and JavaScript loading`. |
| A–F P3 | `docs/api/swagger.yaml` | UNRESOLVED — Existing operations stay the baseline. Approved contract corrections in §4 go in the affected phase with DTOs, decorators, endpoint tests, API lint and version update for public contract changes. `.cursor/rules/api.mdc § API`, `docs/api/swagger.yaml § paths and components`. |

## 11. Handoff requests

**Developer 1.** DERIVED — Please share the `APP_GUARD` integration, `@Public()` import, admin guard/decorator names and OR metadata, authenticated actor ID/role accessor, and permission-check interface for partial field changes. A/B/C/E P3–P4 and F P3–P4 need those. Please share the transactional `ActivityLog` writer signature and the `SystemSetting` singleton seed plus an exported reader of `platform_name` and `currency` for D P3–P4. Let me know whether Identity will own shared Arabic guard and error integration. I can provide category, grandma, product and plan read data for report display once you confirm required fields and signatures. `docs/product/USER_ROLES_AND_PERMISSIONS.md § Route to key mapping, Activity log`, `docs/database/DATABASE_DESIGN.md § Seed data`, `docs/product/FEATURE_CATALOG.md § Feature catalog`.

**Developer 3.** DERIVED — Please share the merge timing and mapped `Order.id`, `Order.customer_id`, `Order.grandma_id`, `Order.status`, `OrderItem.order_id` and `OrderItem.product_id` for F P1/P2/P4 and D P2/P4, plus the proposed ownership read/aggregate data interface. Please confirm how you will enforce `Subscription.plan_id` references on DELETE for E P4 and coordinate `SubscriptionsModule` composition before E P3. I will provide Product/Box schema and the checkout and transactional stock interface, along with `SubscriptionPlan` schema and read data. Let's agree signatures and migration order against merged code. `originals/Monat_AlJaddat_ERD_v2.md § 1.3–1.4`, `docs/architecture/MODULES.md § Modules, Dependency direction`, `docs/product/BUSINESS_LOGIC.md § Checkout validation, Inventory`, `docs/api/swagger.yaml § DELETE /admin/subscription-plans/{planId}`.

## 12. Questions before approval

| ID | Question | Blocked phase | Evidence | Answer |
|---|---|---|---|---|
| U1 | UNRESOLVED — Approve the Swagger OR read keys, and reconcile the feature/permission map and stale Swagger prose? | A P3/P4 | `docs/api/swagger.yaml § /admin/categories, /admin/seasons`; `docs/product/USER_ROLES_AND_PERMISSIONS.md § Route to key mapping` | Either products.view or products.create_edit permits reads. |
| U2 | UNRESOLVED — ADR-022 differs from Swagger for admin seasons, recipes and voice lists. | A/B P3/P4 | `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`; `docs/api/swagger.yaml § corresponding GET paths` | Follow Swagger's array response. |
| U3 | UNRESOLVED — Are the three category rows initial seeds with later admin additions? Confirm seed mechanism, A fixed list sorts, date boundary time zone, and any required database name widths. | A P1 seed, P2–P4 list/date closure | `docs/features/categories-and-seasons.md § 5, 9, 19`; `docs/features/catalog.md § 13`; `docs/database/DATABASE_MIGRATIONS.md § Seeding` | Seed the three documented categories and permit additions. The store timezone is `Asia/Damascus`; a local configurable provider is in place. Sorting, column width, and shared timezone integration remain pending. |
| U4 | UNRESOLVED — Which grandma statuses are public on list and detail? Remove the undocumented grandma-delete failure note when B closes? | B P2–P5 | `docs/api/swagger.yaml § /grandmas, /grandmas/{grandmaId}, /admin/grandmas/{grandmaId}`; `docs/features/grandmas.md § 14`; `docs/features/catalog.md § 5` | |
| U5 | UNRESOLVED — Approve aligning grandma rating prose to ADR-018. Which read boundary should carry aggregate queries, and may intermediate responses omit optional ratings while F is pending? | B/D P3–P4, F P2–P4 | `docs/api/swagger.yaml § Grandma, Product`; `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`; `docs/architecture/MODULES.md § Dependency direction` | |
| U6 | UNRESOLVED — Which field-level permission behavior should apply when grandma status is set at creation or changed, and how should an unavailable grandma affect public plans and new subscriptions? | B P3/P4, E P2/P4 | `docs/product/USER_ROLES_AND_PERMISSIONS.md § Route to key mapping`; `docs/api/swagger.yaml § GrandmaInput, /admin/grandmas/{grandmaId}` | |
| U7 | UNRESOLVED — Approve `Category.allows_shipping` for Q7, or provide stable category identification? Does Boxes require a special category linkage beyond subtype, and may Terra remove the undocumented product-delete note? | C P2–P5 and A P1 only if approved as a schema delta | `docs/planning/OPEN_QUESTIONS.md § Q7`; `docs/api/swagger.yaml § /admin/categories, /admin/products, Box`; `docs/features/products-and-boxes.md § 14` | Add Category.allows_shipping. Box-category linkage and the product-delete note remain undecided. |
| U8 | UNRESOLVED — How should create/update check price, stock, availability and publish fields, and may Terra drop the stale `boxes_gifts` reference? | C P3/P4 | `docs/product/USER_ROLES_AND_PERMISSIONS.md § Permission catalogue, Route to key mapping`; `docs/api/swagger.yaml § /admin/products, /admin/products/{productId}, ProductInput` | |
| U9 | PARTIAL — ADR-026 selects S3 and audio constraints, and Swagger adds audio upload and QR routes. Who owns those routes and the shared storage port, what are their interfaces, and what public website origin should generate `public_url`? | B/C P2–P4 media | `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-026`; `docs/api/swagger.yaml § /admin/uploads/audio, /admin/voice-messages/{voiceMessageId}/qr, VoiceMessage` | |
| U10 | UNRESOLVED — What metric and order statuses define `most_ordered`, and should product detail hide products in hidden categories? | D P2–P4 | `docs/api/swagger.yaml § /products, /products/{productId}`; `docs/features/categories-and-seasons.md § 13` | |
| U11 | UNRESOLVED — Confirm the Developer 1 settings reader/seed owner and outdated language-summary correction. Who owns shared Arabic validation, fallback messages and Swagger examples? | D P3/P4; A–F P4 Arabic error closure | `docs/api/swagger.yaml § PublicSettings, /settings/public, responses`; `docs/database/DATABASE_DESIGN.md § Seed data`; `.cursor/rules/api.mdc § API` | |
| U12 | RESOLVED — `box_id` → `boxes.product_id` (mandatory). Plan price is independent of box catalog price. Contents from linked `box_items`; no plan-contents table. Module composition (G10) is engineering coordination, not a schema blocker. | E P1–P4 | `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-027`; `docs/database/DATABASE_DESIGN.md § SubscriptionPlan`; `docs/api/swagger.yaml § SubscriptionPlan, SubscriptionPlanInput` | ADR-027; mandatory `box_id` in contract v3.2.0. |
| U13 | UNRESOLVED — Approve keeping plan DELETE unregistered until the real Developer 3 reference restriction can be tested? | E P3/P4 DELETE | `docs/api/swagger.yaml § DELETE /admin/subscription-plans/{planId}`; `originals/Monat_AlJaddat_ERD_v2.md § 1.4` | |
| U14 | UNRESOLVED — Approve F's table-first/FK-later migration if Order remains absent, and confirm the documented review-specific 409 codes versus the generic Swagger Conflict example. | F P1, P3–P4 | `docs/database/DATABASE_DESIGN.md § Review`; `docs/features/reviews.md § 13–14`; `docs/api/swagger.yaml § /orders/{orderId}/review, Conflict` | |
| U15 | UNRESOLVED — Approve module-local pagination, audit boundary and Arabic messages under G2–G4, and name their shared integration owners and expected exports. | A–F affected P2–P4 | `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-022`; `docs/product/USER_ROLES_AND_PERMISSIONS.md § Activity log`; `.cursor/rules/api.mdc § API` | Temporary local pagination, audit, and Arabic-message helpers are approved. Shared owners and exports remain to be established. |

## 13. Risks

- DERIVED — Guard arrival changes guest behavior as well as protected access. Re-run public and protected E2E with the merged global guard and real token/permission paths. `.cursor/skills/nestjs-universe/SKILL.md § Invariants`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Roles`.
- DERIVED — Catalog and Grandmas have read needs in both directions and Reviews reads Orders. Agree an acyclic aggregate integration before binding repositories or services. Keep repository ownership in each owning module. `docs/architecture/MODULES.md § Modules, Dependency direction`, `.cursor/skills/nestjs-universe/SKILL.md § Invariants`.
- DERIVED — Shared app imports, subscription composition and migration timestamps can conflict during merge. Coordinate G10 and review cross-branch FK ordering before final checks. A passing drift check does not prove partial indexes or manual SQL. `docs/database/DATABASE_MIGRATIONS.md § Validation gates`, `docs/architecture/MODULES.md § Modules`.
- CONFIRMED — Production media verification requires accepted Q3/Q8, and cooked-food shipping requires Q7. Other product/voice work can advance. `docs/planning/OPEN_QUESTIONS.md § Q3, Q7, Q8`.
- DERIVED — Rating and popularity joins can affect the catalog's read target. Test on PostgreSQL with representative data and per-order weights. Add caching only following a measured miss. `docs/features/catalog.md § 11, 16`, `docs/architecture/ARCHITECTURE_DECISIONS.md § ADR-018`.

## 14. Status

CONFIRMED — This draft does planning only. Terra records the branch, last phase and open tracker IDs as work begins. `AGENTS.md § Invariants`, `docs/planning/DEV2-PENDING.md § Developer 2 pending work`.

| Feature or slice | Status | Branch | Last phase done | Open pending items |
|---|---|---|---|---|
| A Categories and seasons | In Progress | feature/categories-and-seasons | P2 | G1, G2, G3, G4, U3; P4 independent database and prepared-controller HTTP tests pass |
| B Grandmas, recipes and voice | Not Started | | | |
| C Admin products and boxes | In Progress | feature/products-and-boxes | P1; P2-P4 independent work prepared | G1, G2, G3, G4, G5, G9, U7-U9 |
| E Subscription plans only | Not Started | | | |
| D Public product catalog and settings | Verified | feature/public-product-catalog | P5 | Feature F review submission; deployment migration |
| F Reviews and aggregates | Not Started | | | |

## 15. Deviations

- A P1 — User approved adding `Category.allows_shipping` to the initial schema. The existing Swagger and database design remain unchanged at the user's direction. The previously identified admin season pagination contract discrepancy remains for a later phase.
- A P1 — Fix the existing migration test's Windows shell argument quoting. The workspace path contains spaces and its unquoted fixture path prevents the required migration suite from passing.
- A P3 — User approved adding `allows_shipping` to the category API contract. The field is required on admin inputs and admin responses; public category responses retain their existing shape. The OpenAPI version increases to 3.1.0.
- A P3 — The user directed the admin season list to follow Swagger's array response. This supersedes the earlier pagination direction for that route. ADR-022 and Swagger remain in conflict; the user chose Swagger for implementation.
- A P4 — Proceed with independent database-backed tests while P3 remains incomplete, as the user directed. Guard, audit and timezone E2E coverage remains pending.
- A P4 — User confirmed shipping is enabled initially for pantry and boxes. An explicit reference seed creates those rows and the cooked-food row; existing rows are not overwritten. Mutable category names remain a seed identity limitation.
- A P4 — Replace the stale root-route E2E smoke test with a smoke test of the documented public category route. The root controller is not registered by AppModule. Configure test-only TypeORM entity discovery through Nest to avoid duplicate source-module loading.
- A P3 — The user selected `Asia/Damascus`. A local configured store-date provider enables the public season route while the shared provider remains pending under U3.

## 16. Definition of done

- CONFIRMED — Each operation follows the approved Swagger shape and permission metadata. All product-facing messages are Arabic RTL, and technical identifiers stay English. Security review covers DTO validation/projection, ownership, permission bypass rules, audit writes and secret omission. `docs/api/swagger.yaml § paths, ErrorResponse`, `docs/product/USER_ROLES_AND_PERMISSIONS.md § Roles, Activity log`, `AGENTS.md § Invariants`, `.cursor/rules/security.mdc § Security`.
- CONFIRMED — Native ESM with relative `.js` imports, `Relation<T>` for mapped relations, integer keys, and UUID only for voice QR. P1 gates cover up, down, reapply, drift plus applicable schema assertions. Boot never runs migrations or synchronizes schema. `AGENTS.md § Invariants`, `.cursor/rules/backend.mdc § Backend`, `.cursor/rules/database.mdc § Database`, `docs/database/DATABASE_MIGRATIONS.md § Validation gates, Rollback`.
- CONFIRMED — Record the exact required commands and actual results in the feature and progress docs and update status. Required DB-backed tests must actually run and pass. A feature or slice can be Verified only after the required tests pass and every applicable pending item is Done. The plan-slice status does not grant verification of the customer subscription feature. `AGENTS.md § Invariants`, `.cursor/skills/monat-feature-workflow/SKILL.md § MONAT feature workflow`, `docs/database/DATABASE_MIGRATIONS.md § Migration tests`.
