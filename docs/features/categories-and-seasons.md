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

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Create and update. No public write.

## 7. Related entities

Category, Season, Product, SubscriptionPlan.

## 8. Related endpoints

`/admin/categories`, `/admin/seasons`, and the public GET routes.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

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

In Progress.

## 18. Progress

Category and season entities, migration, domain services, and unit tests are written. The migration was applied, reverted, and reapplied on the test database. Schema drift, constraint checks, and the migration infrastructure suite passed. Public category and season controllers are registered. Admin controllers are prepared but unregistered. Admin category input and responses include `allows_shipping`. The admin season list follows Swagger's array response. PostgreSQL-backed category and season integration tests cover public visibility, duplicate names, transactional rollback, missing IDs, and season filtering. The guard, audit writer, shared timezone provider, shared pagination, Arabic message catalog, and remaining feature integration tests remain pending.

The category reference seed is an explicit step: `npm run db:seed:categories` (development), `npm run db:test:seed:categories` (test), or `npm run db:seed:categories:prod` (production dist). It inserts missing names and preserves existing rows.

HTTP validation and response mapping for the prepared admin controllers are exercised against PostgreSQL in a test-only application with fake audit and date providers. The real guard, writer, and shared timezone integration tests remain pending.

The E2E suite also checks the public category route through `AppModule` against the test database. Dependency-specific tests remain TODO.

## 19. Known limitations

The concept examples are cooked food, pantry, and boxes. They are seed data, not hard-coded checks, except the cooked-food shipping ban which keys off the category used for cooked food. How that category is identified is an open question if the name is editable.

The seed uses category names to identify existing rows. If an initial category is renamed, rerunning the seed can insert the original name again. Product-side enforcement of shipping rules remains pending.
