# Database design

Base model: [ERD v2](../../originals/Monat_AlJaddat_ERD_v2.md). This file is the approved delta. Entity and column names below are the ones to implement.

## New tables

### OtpChallenge

| Column | Type | Notes |
|---|---|---|
| id | integer PK | |
| purpose | enum | `register`, `password_reset`, `phone_change` |
| phone | string | Required |
| code_hash | string | Never the raw code |
| expires_at | timestamptz | 5 minutes from creation |
| attempt_count | integer | Default 0, maximum 5 |
| consumed_at | timestamptz | Null until success |
| user_id | integer FK | Null for registration before the user exists |
| first_name, last_name | string | Registration only |
| password_hash | string | Registration only, Argon2id |
| new_phone | string | Phone change only |
| created_at | timestamptz | |

### RefreshToken

| Column | Type | Notes |
|---|---|---|
| id | integer PK | |
| user_id | integer FK | Required |
| token_hash | string | Unique. Store a SHA-256 hash of the opaque token |
| expires_at | timestamptz | 30 days |
| revoked_at | timestamptz | Set on logout and on rotation |
| replaced_by_id | integer FK | Nullable, self |
| created_at | timestamptz | |

## Columns added to existing tables

`Order.inventory_held` boolean, not null, default false. True after a successful reservation, false after release.

Arabic is the only product language (ADR-017). There are no `*_en` columns. The existing Arabic columns keep their names; do not rename them to `name_ar`.

`SystemSetting.currency` is `SYP`. There is no `SystemSetting.language` column and no `language` field in the public settings payload.

`Category.system_key` is a nullable internal identifier. The unique `cooked_food` key identifies the seeded cooked-food category across renames. A database check prevents that category from allowing shipping. Migration 1796002000011 identifies an existing cooked category by its seeded name and stops if categories exist but that identity is ambiguous.

## Changes to the base model

The ERD v2 is the base. These deltas are applied by migration.

### Notification

Migration `1796002000013` adds a trigger on inserts and read-state changes. It publishes the recipient ID on the PostgreSQL `monat_notifications_changed` channel at commit for the [realtime notification API](../api/REALTIME.md).

### Order

Migration `1796002000014` adds a deferred trigger to `order_status_histories`. PostgreSQL publishes the order ID, recorded status, payment status, and history timestamp at commit. Initial `pending` history is excluded.

Migration `1796002000015` adds a B-tree on `order_status_histories (order_id, changed_at, id)`. This matches the filter and sort for customer and admin timelines. The migration builds the index concurrently outside a transaction.

- Status set: `pending`, `confirmed`, `preparing`, `ready`, `out_for_delivery`, `delivered`, `cancelled` (ADR-020).
- `payment_status` set: `unpaid`, `paid`, `refunded`.
- Remove `payment_deadline`.
- Remove `reject_reason`. `cancel_reason` is the only stored reason field for rejection and cancellation (ADR-028, O2). It is required when an admin rejects a `pending` order or cancels with `POST /admin/orders/{orderId}/cancel` or `.../reject`. It is optional when a customer cancels and may be null if the customer omits a reason.

### OrderItem

| Column | Type | Notes |
|---|---|---|
| product_name | `varchar(200)` NOT NULL | Snapshot of `products.name` at order creation (ADR-028, O1). Same type and length as `products.name`. Does not change when the catalog name changes later. |

### Review

The target model is per-product/order-item reviews (ADR-029), replacing the applied order-level model through a new forward migration.

| Column | Type | Notes |
|---|---|---|
| id | integer PK | |
| order_item_id | integer FK | Unique, not null; references OrderItem |
| product_id | integer FK | Not null; derived from OrderItem, never trusted from request |
| rating | integer | 1–5 |
| comment | text | Nullable, maximum 2000 characters |
| published_at | timestamptz | Set at creation |
| created_at, updated_at | timestamptz | Audit timestamps |

Index product_id for aggregates. Replace the unique order_id constraint; do not edit applied migrations. Eligibility expires 7 days after the first delivered status-history entry and is computed, not a stored flag. The owner approved deleting old order-level development reviews rather than assigning them to products. Forward migration 1796002000010 implements this decision and has been applied to `mouna_test`.

### OrderShippingDetail

Store `shipping_company_name` as free text next to `tracking_number`. Remove `shipping_company_id` and the `ShippingCompany` foreign key.

`shipping_city_id` is a nullable FK to `shipping_cities` (ADR-031). New checkout orders require an active city that belongs to `shipping_country_id` and store both the FK and a `recipient_city` name snapshot. Legacy rows keep free-text `recipient_city` with `shipping_city_id = null` (no backfill). The country fee snapshot on the order is unchanged.

### SubscriptionPlan

- `subscription_plans.box_id` is `NOT NULL` and references `boxes.product_id` (the catalog box product's shared primary key). A plan cannot exist without a linked box (U12, A-02; ADR-027).
- `subscription_plans.price` is stored on the plan and is independent of the linked box product's catalog `products.price`.
- Plan contents are not stored on the plan. They are derived at read time from the linked box's `box_items` rows (and the nested box product on API responses). There is no `SubscriptionPlanItem` table.

### Removed entities

Do not create these ERD entities (ADR-021):

- `Holiday` — no holiday calendar (`spec §11` item 8, `§19`, `§22`, `§30`).
- `DeliverySlot` — no weekday slot tables (`spec §9.1`, `§22`).
- `ShippingCompany` — the company name is free text on the order (`spec §9.2`, `§22`).

`City`, `DeliveryZone`, `DeliveryPeriod`, `ShippingCountry`, `ShippingCity`, and `DeliverySetting` remain, as seeded reference data with no admin CRUD. `DeliveryZone.city_id` is mandatory and references `cities.id`. `ShippingCity.shipping_country_id` is mandatory and references `shipping_countries.id` (ADR-031).

## Constraint changes

Keep the ERD checks for one default address, one grandma of the month, order and subscription totals, and made-to-order products.

Replace the payment-transaction check. The ERD forbids both foreign keys at once and still allows both to be null. The approved rule is exactly one target:

```sql
CHECK ((order_id IS NOT NULL) <> (subscription_id IS NOT NULL))
```

Add the same check to `Refund`.

### Payment transactions and refunds (database cluster)

`payment_transactions`:

- `gateway_reference`: `varchar(255)`, nullable. A standard PostgreSQL `UNIQUE` constraint on `gateway_reference` (`UQ_payment_transactions_gateway_reference`); multiple `NULL` values are allowed.
- `payment_url`: nullable `text` used to resume a pending hosted checkout. Excluded from default selects and cleared when a verified webhook records a terminal state.
- `amount`: `numeric(10,2)` NOT NULL. No positive-amount CHECK on the table; amount rules stay in application logic.
- No extra indexes beyond primary and unique keys on this cluster.
- No database constraint that allows only one `succeeded` transaction per parent; that rule is application-level (409).

`refunds`:

- `reason`: `text` NOT NULL.
- `recorded_by` → `users.id` with `ON DELETE RESTRICT`.
- No `created_at` or `updated_at`. No `payment_transaction_id`.
- `amount`: `numeric(10,2)` NOT NULL with `CHECK (amount > 0)` (`chk_refund_amount`).
- Same XOR parent check as `payment_transactions` (`chk_refund_parent`).

## Address-book limit

Each customer may have at most 5 active saved address rows (`deleted_at IS NULL`). Historical soft-deleted rows remain available to orders/subscriptions and do not count. The application must enforce this under concurrency: in the same transaction, take a pessimistic write lock on the owning `User` entity row (`SELECT … FOR UPDATE` against its TypeORM-mapped table), count active addresses, and insert only if the count is below five. Every operation that can increase the active count must take the same parent-row lock. A referenced-address replacement must soft-delete the old row and insert the replacement atomically. Do not use a plain count without the parent-row lock; concurrent requests could both see four rows and create a sixth.

Add this partial index by migration to support the active-address lookup/count:

```sql
CREATE INDEX idx_addresses_active_by_user
  ON addresses (user_id)
  WHERE deleted_at IS NULL;
```

This complements (and does not replace) the ERD partial unique index for one default address. No `Address` column is required for the cap.

## Indexes

Keep the ERD performance indexes. Add: 

| Table | Columns | Why |
|---|---|---|
| RefreshToken | `token_hash` unique | Login refresh lookup |
| OtpChallenge | `(phone, purpose, consumed_at)` | Active challenge lookup |
| PaymentTransaction | `gateway_reference` unique | Webhook idempotency |
| Order | `(inventory_held, status)` | Release scans |
| DeliveryZone | `city_id` | Cascade filter by city (ADR-031) |
| Address | `city_id` | Mandatory city for saved addresses; zone must belong to the city (ADR-031) |
| ShippingCity | `shipping_country_id` | Cascade filter by shipping country; unique with `name` (ADR-031) |

## Types and integrity

- Money and fees: `numeric(10,2)`.
- Stock and quantities: `numeric`, never floating point.
- Timestamps: `timestamptz`.
- Order item `product_name` and `unit_price` are snapshots. Subscription `subtotal`, `fee_amount`, and `total_price` are snapshots.
- Order `cancel_reason` is `text`, nullable, maximum 1000 characters in the API (`RequiredReasonRequest` / `OptionalReasonRequest`).
- Address edits that are already referenced create a new row and soft-delete the old row, as in the ERD.
- Delete of a category, grandma, zone, or product that is still referenced returns 409.

## Seed data

These rows are prepared before launch and have no admin CRUD (`spec §22`, `§26`; ADR-021). The three delivery mechanisms are defined in ADR-025.

| Table | Seed | Mechanism |
|---|---|---|
| `Permission` | The 26 keys in ADR-019 | Data migration |
| `SystemSetting` | One row: `platform_name`, `currency = SYP`. `payment_deadline_minutes` and `commission_rate` are nullable until configured per environment. The owner selected initial values of 30 minutes and 10%. The historical seed migration inserts Swagger-example numerics only so its DDL can satisfy `NOT NULL`; migration `ClearSystemSettingLaunchNumericDefaults` clears them to `NULL`. | Data migration + corrective migration; configure approved values per environment |
| `DeliverySetting` | One row: `min_preparation_hours` (default 4) | Data migration |
| `PaymentMethod` | Active methods | Reference seed |
| `City` | Official local-delivery cities (`name`, `is_active`) | Reference seed |
| `DeliveryZone` | Service zones with a fixed `fee` and mandatory `city_id` | Reference seed |
| `DeliveryPeriod` | Fixed period list (`name`, `start_time`, `end_time`) | Reference seed |
| `ShippingCountry` | Supported countries with a fixed `fee` | Reference seed |
| `ShippingCity` | Closed cities per shipping country (`name`, `is_active`, `shipping_country_id`); Lebanon 10 + Jordan 10 | Reference seed |
| `Category` | `طبخات` (`allows_shipping = false`), `مونة` and `صناديق` (`allows_shipping = true`), all `active` | Category seed (standalone; not part of reference seed) |

Data migrations run with the schema and are idempotent. The reference seed runs after migrations and before traffic, upserts by natural key, and never truncates. The category seed is a separate explicit step: it inserts missing names with `ON CONFLICT (name) DO NOTHING` and never overwrites admin edits or truncates. Development sample data uses a separate development seed that never runs in production. See [DATABASE_MIGRATIONS.md](DATABASE_MIGRATIONS.md#seeding).

## Stock transaction

```text
BEGIN
  lock product rows in id order
  check quantities
  decrement ready and box stock
  insert order with inventory_held = true
COMMIT
```

Lock products in primary-key order to avoid deadlocks. Release uses the order id lock, then the product locks, and clears `inventory_held` in the same transaction.
