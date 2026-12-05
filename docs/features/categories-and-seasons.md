# Categories and seasons

## 1. Feature overview

Admins manage categories and seasons used to filter the catalog and group plans.

## 2. Scope

In: category and season writes. Out: automatic season status storage.

## 3. User roles

Admins with `products.view` or `products.create_edit` may read the category and season lists for product forms. Only admins with `products.create_edit` may create or update these records.

## 4. Permissions

Read: `products.view` or `products.create_edit`. Mutations: `products.create_edit`.

## 5. Business rules

Category status is `active` or `hidden`. Season status is computed from dates. A seasonal subscription does not require a season row.

Season dates use the configured store timezone, which defaults to `Asia/Damascus`.

The initial categories are `طبخات`, `مونة`, and `صناديق`. Their initial `allows_shipping` values are false, true, and true respectively. All three are initially active. Box contents must still satisfy the product shipping rules.

The cooked-food category retains an internal identity when renamed and cannot have shipping enabled. Other categories remain editable.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Create and update. No public write.

## 7. Related entities

Category, Season, Product, SubscriptionPlan.

## 8. Related endpoints

`/admin/categories`, `/admin/seasons`, and the public GET routes.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Category and season DTOs live in `src/modules/catalog/dto/`.

Unique category name. Season end is on or after start.

## 10. Security requirements

Hidden categories are omitted from the public list.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Small reference tables. No cache.

## 12. Background jobs

None.

## 13. Edge cases

Hiding a category hides its products from public lists.

## 14. Failure scenarios

Delete is not in the endpoint list. Do not add a delete route. Hide the row instead.

## 15. Acceptance criteria

Public category list returns active rows only.

## 16. Testing requirements

Integration: hidden category excluded. Unique name returns 409.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

Verified. Cooked-food shipping protection, category and season operations passed PostgreSQL and HTTP verification.

## 18. Progress

The cooked-food category now has a protected internal identity and database constraint. Updating it with shipping enabled returns an Arabic validation error. Tests cover renaming, seed identity, direct database enforcement, and shipping catalog exclusion.

1 December 2026: public category and season controllers use the existing global guard's `@Public()` decorator. Admin controllers are registered with permission decorators and the transaction-aware Identity activity writer. Category mutation and audit commit/rollback passed against PostgreSQL; authenticated HTTP tests cover protected list access and activity records for both category and season creation.

Category and season entities, migration, domain services, and unit tests are written. The migration was applied, reverted, and reapplied on the test database. Schema drift, constraint checks, and the migration infrastructure suite passed. Public and admin category and season controllers are registered. Admin category input and responses include `allows_shipping`. The admin season list follows Swagger's array response. PostgreSQL-backed tests cover public visibility, duplicate names, transactional rollback, missing IDs, season filtering and category activity logging. The controllers and services use shared timezone, pagination, and Arabic message helpers.

The category reference seed is an explicit step: `npm run db:seed:categories` (development), `npm run db:test:seed:categories` (test), or `npm run db:seed:categories:prod` (production dist). It inserts missing names and preserves existing rows.

HTTP validation and response mapping for the prepared admin controllers are exercised against PostgreSQL in a test-only application with fake audit and date providers. AppModule tests also exercise the real guards and activity writer.

The E2E suite also checks the public category route through `AppModule` against the test database.

## 19. Known limitations

The forward migration identifies an existing cooked-food category by its original seeded name. It refuses to run when categories exist but that name is absent, because a renamed category cannot be identified safely without operator input. The migration must be applied before running the updated category seed. Existing non-cooked category seeds still use names to identify rows.
