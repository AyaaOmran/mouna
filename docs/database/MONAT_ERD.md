# MONAT PostgreSQL ERD

Schema snapshot dated 2026-12-03. It covers 36 application tables and 53 foreign keys through migration `AddPaymentSessionUrl1796002000012`.

The schema was read from the local test database and its migration ledger was matched to the repository. The TypeORM migration ledger itself is omitted. The diagrams use PostgreSQL table and column names. Foreign-key cardinality comes from nullability and uniqueness. Column nullability is shown in the domain diagrams.

## System overview

```mermaid
erDiagram
    users ||..o{ activity_logs : "user_id"
    delivery_zones ||..o{ addresses : "delivery_zone_id"
    users ||..o{ addresses : "user_id"
    boxes ||..o{ box_items : "box_id"
    products |o..o{ box_items : "product_id"
    products ||--o| boxes : "product_id"
    voice_messages |o..o{ boxes : "voice_message_id"
    users ||..o{ notifications : "user_id"
    subscription_deliveries |o..o{ notifications : "subscription_delivery_id"
    orders ||--o| order_event_details : "order_id"
    delivery_zones ||..o{ order_event_details : "delivery_zone_id"
    orders ||--o| order_gift_details : "order_id"
    delivery_zones |o..o{ order_gift_details : "recipient_delivery_zone_id"
    orders ||..o{ order_items : "order_id"
    products ||..o{ order_items : "product_id"
    shipping_countries ||..o{ order_shipping_details : "shipping_country_id"
    shipping_cities |o..o{ order_shipping_details : "shipping_city_id"
    orders ||--o| order_shipping_details : "order_id"
    users |o..o{ order_status_histories : "changed_by"
    orders ||..o{ order_status_histories : "order_id"
    addresses |o..o{ orders : "address_id"
    users ||..o{ orders : "customer_id"
    delivery_periods |o..o{ orders : "delivery_period_id"
    grandmas ||..o{ orders : "grandma_id"
    payment_methods |o..o{ orders : "payment_method_id"
    users |o..o{ otp_challenges : "user_id"
    orders |o..o{ payment_transactions : "order_id"
    payment_methods ||..o{ payment_transactions : "payment_method_id"
    subscriptions |o..o{ payment_transactions : "subscription_id"
    products ||..o{ product_images : "product_id"
    categories ||..o{ products : "category_id"
    grandmas ||..o{ products : "grandma_id"
    seasons |o..o{ products : "season_id"
    grandmas ||..o{ recipes : "grandma_id"
    users ||..o{ refresh_tokens : "user_id"
    refresh_tokens |o..o{ refresh_tokens : "replaced_by_id"
    orders |o..o{ refunds : "order_id"
    users ||..o{ refunds : "recorded_by"
    subscriptions |o..o{ refunds : "subscription_id"
    order_items ||..o| reviews : "order_item_id"
    products ||..o{ reviews : "product_id"
    users |o..o{ subscription_cancellation_requests : "reviewed_by"
    subscriptions ||..o{ subscription_cancellation_requests : "subscription_id"
    subscriptions ||..o{ subscription_deliveries : "subscription_id"
    boxes ||..o{ subscription_plans : "box_id"
    grandmas ||..o{ subscription_plans : "grandma_id"
    seasons |o..o{ subscription_plans : "season_id"
    addresses ||..o{ subscriptions : "address_id"
    users ||..o{ subscriptions : "customer_id"
    payment_methods |o..o{ subscriptions : "payment_method_id"
    subscription_plans ||..o{ subscriptions : "plan_id"
    users ||--o{ user_permissions : "user_id"
    permissions ||--o{ user_permissions : "permission_id"
    grandmas ||..o{ voice_messages : "grandma_id"
    delivery_settings
    system_settings
```

## Domain diagrams

Each section shows the table columns for that domain. Tables from other domains appear as relationship endpoints. PK means primary key, FK means foreign key, and UK means a single-column unique constraint.

### Identity and access

```mermaid
erDiagram
    users {
        serial id PK
        user_role role
        varchar first_name "varchar(100)"
        varchar last_name "varchar(100)"
        varchar phone UK "varchar(20)"
        varchar password_hash "varchar(255)"
        user_status status
        timestamptz created_at
        timestamptz updated_at
    }
    permissions {
        serial id PK
        varchar key UK "varchar(100)"
    }
    user_permissions {
        integer user_id PK, FK
        integer permission_id PK, FK
    }
    otp_challenges {
        serial id PK
        otp_purpose purpose
        varchar phone "varchar(20)"
        varchar code_hash "varchar(255)"
        timestamptz expires_at
        integer attempt_count
        timestamptz consumed_at "nullable"
        integer user_id FK "nullable"
        varchar first_name "varchar(100), nullable"
        varchar last_name "varchar(100), nullable"
        varchar password_hash "varchar(255), nullable"
        varchar new_phone "varchar(20), nullable"
        timestamptz created_at
    }
    refresh_tokens {
        serial id PK
        integer user_id FK
        varchar token_hash UK "varchar(64)"
        timestamptz expires_at
        timestamptz revoked_at "nullable"
        integer replaced_by_id FK "nullable"
        timestamptz created_at
    }
    addresses {
        serial id PK
        integer user_id FK
        integer delivery_zone_id FK
        integer city_id FK
        varchar city "varchar(255), legacy text snapshot"
        varchar street "varchar(255)"
        text access_details "nullable"
        varchar phone "varchar(20)"
        boolean is_default
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "nullable"
    }
    activity_logs {
        serial id PK
        integer user_id FK
        varchar action "varchar(100)"
        varchar entity_type "varchar(50), nullable"
        integer entity_id "nullable"
        timestamptz occurred_at
    }
    notifications {
        serial id PK
        integer user_id FK
        notification_type type
        text message
        notification_status status
        integer order_id "nullable"
        integer subscription_id "nullable"
        timestamptz created_at
        integer subscription_delivery_id FK "nullable"
    }
    system_settings {
        integer id PK
        varchar platform_name "varchar(100)"
        varchar currency "varchar(3)"
        integer payment_deadline_minutes "nullable"
        numeric commission_rate "numeric(5,2), nullable"
        timestamptz updated_at
    }
    users ||..o{ activity_logs : "user_id"
    delivery_zones ||..o{ addresses : "delivery_zone_id"
    users ||..o{ addresses : "user_id"
    users ||..o{ notifications : "user_id"
    subscription_deliveries |o..o{ notifications : "subscription_delivery_id"
    users |o..o{ order_status_histories : "changed_by"
    addresses |o..o{ orders : "address_id"
    users ||..o{ orders : "customer_id"
    users |o..o{ otp_challenges : "user_id"
    users ||..o{ refresh_tokens : "user_id"
    refresh_tokens |o..o{ refresh_tokens : "replaced_by_id"
    users ||..o{ refunds : "recorded_by"
    users |o..o{ subscription_cancellation_requests : "reviewed_by"
    addresses ||..o{ subscriptions : "address_id"
    users ||..o{ subscriptions : "customer_id"
    users ||--o{ user_permissions : "user_id"
    permissions ||--o{ user_permissions : "permission_id"
```

### Catalog and grandmas

```mermaid
erDiagram
    grandmas {
        serial id PK
        varchar name "varchar(100)"
        varchar image_url "nullable"
        text story "nullable"
        text bio "nullable"
        varchar admin_phone "nullable"
        time order_hours_from "nullable"
        time order_hours_to "nullable"
        grandma_status status
        boolean is_grandma_of_month
        timestamptz created_at
        timestamptz updated_at
    }
    recipes {
        serial id PK
        integer grandma_id FK
        varchar title "varchar(200)"
        text content "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    voice_messages {
        serial id PK
        uuid uuid UK
        integer grandma_id FK
        varchar audio_url
        varchar title "varchar(200), nullable"
        voice_message_status status
        timestamptz created_at
        timestamptz updated_at
    }
    categories {
        serial id PK
        varchar name UK
        category_status status
        boolean allows_shipping
        timestamptz created_at
        timestamptz updated_at
        varchar system_key "varchar(32), nullable"
    }
    seasons {
        serial id PK
        varchar name
        date start_date
        date end_date
        timestamptz created_at
        timestamptz updated_at
    }
    products {
        serial id PK
        integer grandma_id FK
        integer category_id FK
        integer season_id FK "nullable"
        varchar name "varchar(200)"
        text description "nullable"
        numeric price "numeric(10,2)"
        varchar sale_unit "varchar(50)"
        varchar storage_method "varchar(500), nullable"
        product_status status
        fulfillment_type fulfillment_type
        integer lead_time_days "nullable"
        numeric stock "nullable"
        boolean allow_scheduling
        boolean channel_regular
        boolean channel_shipping
        boolean channel_event
        timestamptz created_at
        timestamptz updated_at
    }
    product_images {
        serial id PK
        integer product_id FK
        varchar image_url
    }
    boxes {
        integer product_id PK, FK
        integer voice_message_id FK "nullable"
    }
    box_items {
        serial id PK
        integer box_id FK
        integer product_id FK "nullable"
        varchar item_name "varchar(200), nullable"
        numeric quantity
    }
    boxes ||..o{ box_items : "box_id"
    products |o..o{ box_items : "product_id"
    products ||--o| boxes : "product_id"
    voice_messages |o..o{ boxes : "voice_message_id"
    products ||..o{ order_items : "product_id"
    grandmas ||..o{ orders : "grandma_id"
    products ||..o{ product_images : "product_id"
    categories ||..o{ products : "category_id"
    grandmas ||..o{ products : "grandma_id"
    seasons |o..o{ products : "season_id"
    grandmas ||..o{ recipes : "grandma_id"
    products ||..o{ reviews : "product_id"
    boxes ||..o{ subscription_plans : "box_id"
    grandmas ||..o{ subscription_plans : "grandma_id"
    seasons |o..o{ subscription_plans : "season_id"
    grandmas ||..o{ voice_messages : "grandma_id"
```

### Orders and reviews

```mermaid
erDiagram
    orders {
        serial id PK
        integer customer_id FK
        integer grandma_id FK
        order_type order_type
        boolean is_scheduled
        boolean is_gift
        order_status status
        order_payment_status payment_status
        integer payment_method_id FK "nullable"
        integer address_id FK "nullable"
        date delivery_date "nullable"
        integer delivery_period_id FK "nullable"
        date prepare_start_date "nullable"
        numeric subtotal "numeric(10,2)"
        numeric fee_amount "numeric(10,2)"
        numeric total_amount "numeric(10,2)"
        text customer_notes "nullable"
        text delivery_responsible_note "nullable"
        text cancel_reason "nullable"
        boolean inventory_held
        timestamptz created_at
        timestamptz updated_at
    }
    order_items {
        serial id PK
        integer order_id FK
        integer product_id FK
        varchar product_name "varchar(200)"
        numeric quantity
        numeric unit_price "numeric(10,2)"
    }
    order_status_histories {
        serial id PK
        integer order_id FK
        order_status status
        integer changed_by FK "nullable"
        timestamptz changed_at
        text note "nullable"
    }
    order_shipping_details {
        integer order_id PK, FK
        integer shipping_country_id FK
        integer shipping_city_id FK "nullable"
        varchar recipient_city "varchar(255)"
        varchar recipient_name "varchar(255)"
        varchar recipient_phone "varchar(20)"
        text recipient_address
        date preferred_send_date "nullable"
        text shipping_notes "nullable"
        varchar shipping_company_name "varchar(100), nullable"
        varchar tracking_number "varchar(100), nullable"
    }
    order_event_details {
        integer order_id PK, FK
        event_type event_type
        date event_date
        time event_time
        integer guests_count
        integer delivery_zone_id FK
        text event_address
        varchar contact_phone "varchar(20)"
        text special_notes "nullable"
    }
    order_gift_details {
        integer order_id PK, FK
        varchar recipient_name "varchar(255), nullable"
        varchar recipient_phone "varchar(20), nullable"
        integer recipient_delivery_zone_id FK "nullable"
        text recipient_address "nullable"
        varchar wrapping_type "varchar(255)"
        text card_message "nullable"
        varchar sender_name "varchar(255), nullable"
        boolean hide_sender
    }
    reviews {
        serial id PK
        integer rating
        text comment "nullable"
        timestamptz published_at
        timestamptz created_at
        timestamptz updated_at
        integer order_item_id FK, UK
        integer product_id FK
    }
    orders ||--o| order_event_details : "order_id"
    delivery_zones ||..o{ order_event_details : "delivery_zone_id"
    orders ||--o| order_gift_details : "order_id"
    delivery_zones |o..o{ order_gift_details : "recipient_delivery_zone_id"
    orders ||..o{ order_items : "order_id"
    products ||..o{ order_items : "product_id"
    shipping_countries ||..o{ order_shipping_details : "shipping_country_id"
    shipping_cities |o..o{ order_shipping_details : "shipping_city_id"
    orders ||--o| order_shipping_details : "order_id"
    users |o..o{ order_status_histories : "changed_by"
    orders ||..o{ order_status_histories : "order_id"
    addresses |o..o{ orders : "address_id"
    users ||..o{ orders : "customer_id"
    delivery_periods |o..o{ orders : "delivery_period_id"
    grandmas ||..o{ orders : "grandma_id"
    payment_methods |o..o{ orders : "payment_method_id"
    orders |o..o{ payment_transactions : "order_id"
    orders |o..o{ refunds : "order_id"
    order_items ||..o| reviews : "order_item_id"
    products ||..o{ reviews : "product_id"
```

### Subscriptions

```mermaid
erDiagram
    subscription_plans {
        serial id PK
        integer grandma_id FK
        integer season_id FK "nullable"
        integer box_id FK
        plan_type plan_type
        varchar name "varchar(200)"
        varchar image_url "nullable"
        numeric price "numeric(10,2)"
        integer duration_days
        integer deliveries_count
        plan_availability_status availability_status
        timestamptz created_at
        timestamptz updated_at
    }
    subscriptions {
        serial id PK
        integer plan_id FK
        integer customer_id FK
        integer address_id FK
        subscription_status status
        date start_date
        date end_date "nullable"
        integer payment_method_id FK "nullable"
        timestamptz payment_deadline "nullable"
        numeric subtotal "numeric(10,2)"
        numeric fee_amount "numeric(10,2)"
        numeric total_price "numeric(10,2)"
        timestamptz created_at
        timestamptz updated_at
    }
    subscription_deliveries {
        serial id PK
        integer subscription_id FK
        date delivery_date
        subscription_delivery_status status
        timestamptz updated_at
    }
    subscription_cancellation_requests {
        serial id PK
        integer subscription_id FK
        timestamptz requested_at
        text reason "nullable"
        cancellation_request_status status
        integer reviewed_by FK "nullable"
        timestamptz reviewed_at "nullable"
    }
    subscription_deliveries |o..o{ notifications : "subscription_delivery_id"
    subscriptions |o..o{ payment_transactions : "subscription_id"
    subscriptions |o..o{ refunds : "subscription_id"
    users |o..o{ subscription_cancellation_requests : "reviewed_by"
    subscriptions ||..o{ subscription_cancellation_requests : "subscription_id"
    subscriptions ||..o{ subscription_deliveries : "subscription_id"
    boxes ||..o{ subscription_plans : "box_id"
    grandmas ||..o{ subscription_plans : "grandma_id"
    seasons |o..o{ subscription_plans : "season_id"
    addresses ||..o{ subscriptions : "address_id"
    users ||..o{ subscriptions : "customer_id"
    payment_methods |o..o{ subscriptions : "payment_method_id"
    subscription_plans ||..o{ subscriptions : "plan_id"
```

### Payments

```mermaid
erDiagram
    payment_methods {
        serial id PK
        varchar name UK "varchar(255)"
        varchar type "varchar(32)"
        boolean is_active
    }
    payment_transactions {
        serial id PK
        integer order_id FK "nullable"
        integer subscription_id FK "nullable"
        integer payment_method_id FK
        varchar gateway_reference UK "varchar(255), nullable"
        numeric amount "numeric(10,2)"
        payment_transaction_status status
        text failure_reason "nullable"
        timestamptz created_at
        timestamptz updated_at
        text payment_url "nullable"
    }
    refunds {
        serial id PK
        integer order_id FK "nullable"
        integer subscription_id FK "nullable"
        numeric amount "numeric(10,2)"
        text reason
        integer recorded_by FK
        timestamptz recorded_at
    }
    payment_methods |o..o{ orders : "payment_method_id"
    orders |o..o{ payment_transactions : "order_id"
    payment_methods ||..o{ payment_transactions : "payment_method_id"
    subscriptions |o..o{ payment_transactions : "subscription_id"
    orders |o..o{ refunds : "order_id"
    users ||..o{ refunds : "recorded_by"
    subscriptions |o..o{ refunds : "subscription_id"
    payment_methods |o..o{ subscriptions : "payment_method_id"
```

### Delivery and shipping

```mermaid
erDiagram
    cities {
        serial id PK
        varchar name UK "varchar(255)"
        boolean is_active
    }
    delivery_zones {
        serial id PK
        varchar name UK "varchar(255)"
        numeric fee "numeric(10,2)"
        boolean is_active
        integer city_id FK
    }
    delivery_periods {
        serial id PK
        varchar name UK "varchar(255)"
        time start_time
        time end_time
    }
    shipping_countries {
        serial id PK
        varchar name UK "varchar(255)"
        numeric fee "numeric(10,2)"
        boolean is_active
    }
    shipping_cities {
        serial id PK
        integer shipping_country_id FK
        varchar name "varchar(255)"
        boolean is_active
    }
    delivery_settings {
        integer id PK
        integer min_preparation_hours
        timestamptz updated_at
    }
    cities ||--o{ delivery_zones : "city_id"
    cities ||--o{ addresses : "city_id"
    delivery_zones ||..o{ addresses : "delivery_zone_id"
    delivery_zones ||..o{ order_event_details : "delivery_zone_id"
    delivery_zones |o..o{ order_gift_details : "recipient_delivery_zone_id"
    shipping_countries ||--o{ shipping_cities : "shipping_country_id"
    shipping_countries ||..o{ order_shipping_details : "shipping_country_id"
    shipping_cities |o..o{ order_shipping_details : "shipping_city_id"
    delivery_periods |o..o{ orders : "delivery_period_id"
```

## Constraints and indexes

Composite keys and named integrity rules are listed below. Foreign-key references and deletion actions match PostgreSQL. PostgreSQL creates indexes for primary and unique constraints.

### Identity and access

| Table | Name | Definition |
| --- | --- | --- |
| `users` | `PK_a3ffb1c0c8416b9fc6f907b7433` | `PRIMARY KEY (id)` |
| `users` | `UQ_a000cca60bcf04454e727699490` | `UNIQUE (phone)` |
| `users` | `idx_users_role_phone` | `CREATE INDEX idx_users_role_phone ON public.users USING btree (role, phone)` |
| `permissions` | `PK_920331560282b8bd21bb02290df` | `PRIMARY KEY (id)` |
| `permissions` | `UQ_017943867ed5ceef9c03edd9745` | `UNIQUE (key)` |
| `user_permissions` | `FK_3495bd31f1862d02931e8e8d2e8` | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `user_permissions` | `FK_8145f5fadacd311693c15e41f10` | `FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE` |
| `user_permissions` | `PK_a537c48b1f80e8626a71cb56589` | `PRIMARY KEY (user_id, permission_id)` |
| `otp_challenges` | `chk_otp_attempts` | `CHECK (((attempt_count >= 0) AND (attempt_count <= 5)))` |
| `otp_challenges` | `FK_bc8cf2568282e1080164be8fc1c` | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `otp_challenges` | `PK_c34f21df6c8aa51229715452068` | `PRIMARY KEY (id)` |
| `otp_challenges` | `idx_otp_phone_purpose_consumed` | `CREATE INDEX idx_otp_phone_purpose_consumed ON public.otp_challenges USING btree (phone, purpose, consumed_at)` |
| `refresh_tokens` | `FK_3ddc983c5f7bcf132fd8732c3f4` | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `refresh_tokens` | `FK_860225ddfe4588a6d26e31b0c21` | `FOREIGN KEY (replaced_by_id) REFERENCES refresh_tokens(id) ON DELETE SET NULL` |
| `refresh_tokens` | `PK_7d8bee0204106019488c4c50ffa` | `PRIMARY KEY (id)` |
| `refresh_tokens` | `UQ_a7838d2ba25be1342091b6695f1` | `UNIQUE (token_hash)` |
| `refresh_tokens` | `idx_refresh_tokens_user` | `CREATE INDEX idx_refresh_tokens_user ON public.refresh_tokens USING btree (user_id)` |
| `addresses` | `FK_addresses_delivery_zone` | `FOREIGN KEY (delivery_zone_id) REFERENCES delivery_zones(id) ON DELETE RESTRICT` |
| `addresses` | `FK_addresses_city` | `FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE RESTRICT` |
| `addresses` | `FK_addresses_user` | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `addresses` | `PK_addresses` | `PRIMARY KEY (id)` |
| `addresses` | `idx_addresses_active_by_user` | `CREATE INDEX idx_addresses_active_by_user ON public.addresses USING btree (user_id) WHERE (deleted_at IS NULL)` |
| `addresses` | `idx_addresses_city_id` | `CREATE INDEX idx_addresses_city_id ON public.addresses USING btree (city_id)` |
| `addresses` | `uq_user_default_address` | `CREATE UNIQUE INDEX uq_user_default_address ON public.addresses USING btree (user_id) WHERE ((is_default = true) AND (deleted_at IS NULL))` |
| `activity_logs` | `FK_d54f841fa5478e4734590d44036` | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT` |
| `activity_logs` | `PK_f25287b6140c5ba18d38776a796` | `PRIMARY KEY (id)` |
| `activity_logs` | `idx_activity_logs_entity_type` | `CREATE INDEX idx_activity_logs_entity_type ON public.activity_logs USING btree (entity_type)` |
| `activity_logs` | `idx_activity_logs_occurred_at` | `CREATE INDEX idx_activity_logs_occurred_at ON public.activity_logs USING btree (occurred_at)` |
| `activity_logs` | `idx_activity_logs_user` | `CREATE INDEX idx_activity_logs_user ON public.activity_logs USING btree (user_id)` |
| `notifications` | `FK_9a8a82462cab47c73d25f49261f` | `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE` |
| `notifications` | `fk_notification_subscription_delivery` | `FOREIGN KEY (subscription_delivery_id) REFERENCES subscription_deliveries(id) ON DELETE SET NULL` |
| `notifications` | `PK_6a72c3c0f683f6462415e653c3a` | `PRIMARY KEY (id)` |
| `notifications` | `idx_notifications_user_status_created` | `CREATE INDEX idx_notifications_user_status_created ON public.notifications USING btree (user_id, status, created_at)` |
| `notifications` | `uq_subscription_delivery_reminder` | `CREATE UNIQUE INDEX uq_subscription_delivery_reminder ON public.notifications USING btree (subscription_delivery_id) WHERE ((subscription_delivery_id IS NOT NULL) AND (type = 'subscription_delivery_upcoming'::notification_type))` |
| `system_settings` | `chk_system_settings_commission` | `CHECK (((commission_rate >= (0)::numeric) AND (commission_rate <= (100)::numeric)))` |
| `system_settings` | `chk_system_settings_deadline` | `CHECK ((payment_deadline_minutes > 0))` |
| `system_settings` | `chk_system_settings_singleton` | `CHECK ((id = 1))` |
| `system_settings` | `PK_82521f08790d248b2a80cc85d40` | `PRIMARY KEY (id)` |

### Catalog and grandmas

| Table | Name | Definition |
| --- | --- | --- |
| `grandmas` | `PK_grandmas` | `PRIMARY KEY (id)` |
| `grandmas` | `uq_grandma_of_month` | `CREATE UNIQUE INDEX uq_grandma_of_month ON public.grandmas USING btree (is_grandma_of_month) WHERE (is_grandma_of_month = true)` |
| `recipes` | `FK_recipes_grandma` | `FOREIGN KEY (grandma_id) REFERENCES grandmas(id)` |
| `recipes` | `PK_recipes` | `PRIMARY KEY (id)` |
| `voice_messages` | `FK_voice_messages_grandma` | `FOREIGN KEY (grandma_id) REFERENCES grandmas(id)` |
| `voice_messages` | `PK_voice_messages` | `PRIMARY KEY (id)` |
| `voice_messages` | `UQ_voice_messages_uuid` | `UNIQUE (uuid)` |
| `categories` | `CHK_cooked_category_no_shipping` | `CHECK ((((system_key)::text IS DISTINCT FROM 'cooked_food'::text) OR (allows_shipping = false)))` |
| `categories` | `PK_categories` | `PRIMARY KEY (id)` |
| `categories` | `UQ_categories_name` | `UNIQUE (name)` |
| `categories` | `UQ_categories_system_key` | `CREATE UNIQUE INDEX "UQ_categories_system_key" ON public.categories USING btree (system_key) WHERE (system_key IS NOT NULL)` |
| `seasons` | `chk_season_dates` | `CHECK ((end_date >= start_date))` |
| `seasons` | `PK_seasons` | `PRIMARY KEY (id)` |
| `products` | `chk_product_made_to_order` | `CHECK (((fulfillment_type <> 'made_to_order'::fulfillment_type) OR ((lead_time_days IS NOT NULL) AND (lead_time_days > 0) AND (allow_scheduling = true))))` |
| `products` | `FK_products_category` | `FOREIGN KEY (category_id) REFERENCES categories(id)` |
| `products` | `FK_products_grandma` | `FOREIGN KEY (grandma_id) REFERENCES grandmas(id)` |
| `products` | `FK_products_season` | `FOREIGN KEY (season_id) REFERENCES seasons(id)` |
| `products` | `PK_products` | `PRIMARY KEY (id)` |
| `products` | `idx_products_grandma_category_status` | `CREATE INDEX idx_products_grandma_category_status ON public.products USING btree (grandma_id, category_id, status)` |
| `product_images` | `FK_product_images_product` | `FOREIGN KEY (product_id) REFERENCES products(id)` |
| `product_images` | `PK_product_images` | `PRIMARY KEY (id)` |
| `boxes` | `FK_boxes_product` | `FOREIGN KEY (product_id) REFERENCES products(id)` |
| `boxes` | `FK_boxes_voice_message` | `FOREIGN KEY (voice_message_id) REFERENCES voice_messages(id)` |
| `boxes` | `PK_boxes` | `PRIMARY KEY (product_id)` |
| `box_items` | `chk_box_item_quantity` | `CHECK ((quantity > (0)::numeric))` |
| `box_items` | `chk_box_item_reference` | `CHECK (((product_id IS NOT NULL) OR (item_name IS NOT NULL)))` |
| `box_items` | `FK_box_items_box` | `FOREIGN KEY (box_id) REFERENCES boxes(product_id)` |
| `box_items` | `FK_box_items_product` | `FOREIGN KEY (product_id) REFERENCES products(id)` |
| `box_items` | `PK_box_items` | `PRIMARY KEY (id)` |

### Orders and reviews

| Table | Name | Definition |
| --- | --- | --- |
| `orders` | `chk_order_total_amount` | `CHECK ((total_amount = (subtotal + fee_amount)))` |
| `orders` | `FK_orders_address` | `FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE RESTRICT` |
| `orders` | `FK_orders_customer` | `FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE RESTRICT` |
| `orders` | `FK_orders_delivery_period` | `FOREIGN KEY (delivery_period_id) REFERENCES delivery_periods(id) ON DELETE RESTRICT` |
| `orders` | `FK_orders_grandma` | `FOREIGN KEY (grandma_id) REFERENCES grandmas(id) ON DELETE RESTRICT` |
| `orders` | `FK_orders_payment_method` | `FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE RESTRICT` |
| `orders` | `PK_orders` | `PRIMARY KEY (id)` |
| `orders` | `idx_orders_customer_status_created` | `CREATE INDEX idx_orders_customer_status_created ON public.orders USING btree (customer_id, status, created_at DESC)` |
| `orders` | `idx_orders_grandma_status_delivery` | `CREATE INDEX idx_orders_grandma_status_delivery ON public.orders USING btree (grandma_id, status, delivery_date)` |
| `orders` | `idx_orders_inventory_held_status` | `CREATE INDEX idx_orders_inventory_held_status ON public.orders USING btree (inventory_held, status)` |
| `order_items` | `chk_order_item_quantity` | `CHECK ((quantity > (0)::numeric))` |
| `order_items` | `FK_order_items_order` | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `order_items` | `FK_order_items_product` | `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT` |
| `order_items` | `PK_order_items` | `PRIMARY KEY (id)` |
| `order_status_histories` | `FK_order_status_histories_changed_by` | `FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL` |
| `order_status_histories` | `FK_order_status_histories_order` | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `order_status_histories` | `PK_order_status_histories` | `PRIMARY KEY (id)` |
| `order_shipping_details` | `FK_order_shipping_details_country` | `FOREIGN KEY (shipping_country_id) REFERENCES shipping_countries(id) ON DELETE RESTRICT` |
| `order_shipping_details` | `FK_order_shipping_details_shipping_city` | `FOREIGN KEY (shipping_city_id) REFERENCES shipping_cities(id) ON DELETE RESTRICT` |
| `order_shipping_details` | `FK_order_shipping_details_order` | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `order_shipping_details` | `PK_order_shipping_details` | `PRIMARY KEY (order_id)` |
| `order_shipping_details` | `idx_order_shipping_details_shipping_city_id` | `CREATE INDEX idx_order_shipping_details_shipping_city_id ON public.order_shipping_details USING btree (shipping_city_id)` |
| `order_event_details` | `chk_order_event_guests_count` | `CHECK ((guests_count > 0))` |
| `order_event_details` | `FK_order_event_details_order` | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `order_event_details` | `FK_order_event_details_zone` | `FOREIGN KEY (delivery_zone_id) REFERENCES delivery_zones(id) ON DELETE RESTRICT` |
| `order_event_details` | `PK_order_event_details` | `PRIMARY KEY (order_id)` |
| `order_gift_details` | `FK_order_gift_details_order` | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE` |
| `order_gift_details` | `FK_order_gift_details_zone` | `FOREIGN KEY (recipient_delivery_zone_id) REFERENCES delivery_zones(id) ON DELETE RESTRICT` |
| `order_gift_details` | `PK_order_gift_details` | `PRIMARY KEY (order_id)` |
| `reviews` | `CHK_reviews_comment_length` | `CHECK ((char_length(comment) <= 2000))` |
| `reviews` | `CHK_reviews_rating` | `CHECK (((rating >= 1) AND (rating <= 5)))` |
| `reviews` | `FK_reviews_order_item` | `FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE RESTRICT` |
| `reviews` | `FK_reviews_product` | `FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT` |
| `reviews` | `PK_reviews` | `PRIMARY KEY (id)` |
| `reviews` | `UQ_reviews_order_item_id` | `UNIQUE (order_item_id)` |
| `reviews` | `IDX_reviews_product_id` | `CREATE INDEX "IDX_reviews_product_id" ON public.reviews USING btree (product_id)` |

### Subscriptions

| Table | Name | Definition |
| --- | --- | --- |
| `subscription_plans` | `chk_subscription_plan_deliveries_count` | `CHECK ((deliveries_count > 0))` |
| `subscription_plans` | `chk_subscription_plan_duration_days` | `CHECK ((duration_days > 0))` |
| `subscription_plans` | `FK_subscription_plans_box` | `FOREIGN KEY (box_id) REFERENCES boxes(product_id)` |
| `subscription_plans` | `FK_subscription_plans_grandma` | `FOREIGN KEY (grandma_id) REFERENCES grandmas(id)` |
| `subscription_plans` | `FK_subscription_plans_season` | `FOREIGN KEY (season_id) REFERENCES seasons(id)` |
| `subscription_plans` | `PK_subscription_plans` | `PRIMARY KEY (id)` |
| `subscriptions` | `chk_subscription_total_price` | `CHECK ((total_price = (subtotal + fee_amount)))` |
| `subscriptions` | `FK_subscriptions_address` | `FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE RESTRICT` |
| `subscriptions` | `FK_subscriptions_customer` | `FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE RESTRICT` |
| `subscriptions` | `FK_subscriptions_payment_method` | `FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE RESTRICT` |
| `subscriptions` | `FK_subscriptions_plan` | `FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE RESTRICT` |
| `subscriptions` | `PK_subscriptions` | `PRIMARY KEY (id)` |
| `subscriptions` | `idx_subscriptions_status_payment_deadline` | `CREATE INDEX idx_subscriptions_status_payment_deadline ON public.subscriptions USING btree (status, payment_deadline)` |
| `subscription_deliveries` | `FK_subscription_deliveries_subscription` | `FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE RESTRICT` |
| `subscription_deliveries` | `PK_subscription_deliveries` | `PRIMARY KEY (id)` |
| `subscription_deliveries` | `idx_subscription_deliveries_subscription_status_delivery_date` | `CREATE INDEX idx_subscription_deliveries_subscription_status_delivery_date ON public.subscription_deliveries USING btree (subscription_id, status, delivery_date)` |
| `subscription_cancellation_requests` | `FK_subscription_cancellation_requests_reviewed_by` | `FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL` |
| `subscription_cancellation_requests` | `FK_subscription_cancellation_requests_subscription` | `FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE RESTRICT` |
| `subscription_cancellation_requests` | `PK_subscription_cancellation_requests` | `PRIMARY KEY (id)` |

### Payments

| Table | Name | Definition |
| --- | --- | --- |
| `payment_methods` | `CHK_payment_methods_type` | `CHECK (((type)::text = ANY ((ARRAY['cash_on_delivery'::character varying, 'electronic'::character varying])::text[])))` |
| `payment_methods` | `PK_34f9b8c6dfb4ac3559f7e2820d1` | `PRIMARY KEY (id)` |
| `payment_methods` | `UQ_a793d7354d7c3aaf76347ee5a66` | `UNIQUE (name)` |
| `payment_transactions` | `chk_payment_transaction_parent` | `CHECK (((order_id IS NOT NULL) <> (subscription_id IS NOT NULL)))` |
| `payment_transactions` | `FK_payment_transactions_order` | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT` |
| `payment_transactions` | `FK_payment_transactions_payment_method` | `FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE RESTRICT` |
| `payment_transactions` | `FK_payment_transactions_subscription` | `FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE RESTRICT` |
| `payment_transactions` | `PK_payment_transactions` | `PRIMARY KEY (id)` |
| `payment_transactions` | `UQ_payment_transactions_gateway_reference` | `UNIQUE (gateway_reference)` |
| `refunds` | `chk_refund_amount` | `CHECK ((amount > (0)::numeric))` |
| `refunds` | `chk_refund_parent` | `CHECK (((order_id IS NOT NULL) <> (subscription_id IS NOT NULL)))` |
| `refunds` | `FK_refunds_order` | `FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT` |
| `refunds` | `FK_refunds_recorded_by` | `FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE RESTRICT` |
| `refunds` | `FK_refunds_subscription` | `FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE RESTRICT` |
| `refunds` | `PK_refunds` | `PRIMARY KEY (id)` |

### Delivery and shipping

| Table | Name | Definition |
| --- | --- | --- |
| `cities` | `PK_cities` | `PRIMARY KEY (id)` |
| `cities` | `UQ_cities_name` | `UNIQUE (name)` |
| `delivery_zones` | `CHK_delivery_zones_fee_nonneg` | `CHECK ((fee >= (0)::numeric))` |
| `delivery_zones` | `PK_88bc4c12be62436a61930cf34a9` | `PRIMARY KEY (id)` |
| `delivery_zones` | `UQ_03aaaa541dc091f178fcc2124d7` | `UNIQUE (name)` |
| `delivery_zones` | `FK_delivery_zones_city` | `FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE RESTRICT` |
| `delivery_zones` | `idx_delivery_zones_city_id` | `CREATE INDEX idx_delivery_zones_city_id ON public.delivery_zones USING btree (city_id)` |
| `delivery_periods` | `CHK_delivery_periods_time_order` | `CHECK ((start_time < end_time))` |
| `delivery_periods` | `PK_fda33bb9b604f5b21a66de5f965` | `PRIMARY KEY (id)` |
| `delivery_periods` | `UQ_a942f5c9f76487fa54ddd8a7273` | `UNIQUE (name)` |
| `shipping_countries` | `CHK_shipping_countries_fee_nonneg` | `CHECK ((fee >= (0)::numeric))` |
| `shipping_countries` | `PK_83c186c14bddf456e92f76bbfc9` | `PRIMARY KEY (id)` |
| `shipping_countries` | `UQ_475cb618a530d931ecbacae29f9` | `UNIQUE (name)` |
| `shipping_cities` | `PK_shipping_cities` | `PRIMARY KEY (id)` |
| `shipping_cities` | `UQ_shipping_cities_country_name` | `UNIQUE (shipping_country_id, name)` |
| `shipping_cities` | `FK_shipping_cities_shipping_country` | `FOREIGN KEY (shipping_country_id) REFERENCES shipping_countries(id) ON DELETE RESTRICT` |
| `shipping_cities` | `idx_shipping_cities_shipping_country_id` | `CREATE INDEX idx_shipping_cities_shipping_country_id ON public.shipping_cities USING btree (shipping_country_id)` |
| `delivery_settings` | `CHK_delivery_settings_min_preparation_hours_nonneg` | `CHECK ((min_preparation_hours >= 0))` |
| `delivery_settings` | `CHK_delivery_settings_singleton_id` | `CHECK ((id = 1))` |
| `delivery_settings` | `PK_4e465b6ab6d5d228142f32ec5d5` | `PRIMARY KEY (id)` |

## PostgreSQL enums

| Type | Values |
| --- | --- |
| `cancellation_request_status` | `pending`, `approved`, `rejected` |
| `category_status` | `active`, `hidden` |
| `event_type` | `wedding`, `engagement`, `graduation`, `birthday`, `gathering`, `company_event`, `other` |
| `fulfillment_type` | `ready`, `made_to_order` |
| `grandma_status` | `pending`, `active`, `unavailable` |
| `notification_status` | `unread`, `read` |
| `notification_type` | `order_status_changed`, `payment_requested`, `order_rejected`, `subscription_delivery_upcoming`, `subscription_activated`, `subscription_ended` |
| `order_payment_status` | `unpaid`, `paid`, `refunded` |
| `order_status` | `pending`, `confirmed`, `preparing`, `ready`, `out_for_delivery`, `delivered`, `cancelled` |
| `order_type` | `regular`, `shipping`, `event` |
| `otp_purpose` | `register`, `password_reset`, `phone_change` |
| `payment_transaction_status` | `pending`, `succeeded`, `failed` |
| `plan_availability_status` | `active`, `unavailable` |
| `plan_type` | `weekly`, `seasonal` |
| `product_status` | `draft`, `active`, `hidden` |
| `subscription_delivery_status` | `scheduled`, `preparing`, `delivered`, `cancelled` |
| `subscription_status` | `pending_payment`, `active`, `completed`, `cancelled` |
| `user_role` | `customer`, `admin`, `super_admin` |
| `user_status` | `active`, `disabled` |
| `voice_message_status` | `active`, `inactive` |

## Design notes

- Customer accounts can keep up to five active saved addresses. The application locks the owning user row when creating or replacing an address. Orders and subscriptions can still reference soft-deleted addresses.
- Order items store the product name and unit price at checkout. Order cancellation and rejection share the nullable `cancel_reason` field. An admin action requires a reason.
- Each order item supports one review. The application derives the product from the order item and accepts submissions for seven days after the first delivered status-history entry. Product ratings are aggregated using the indexed `reviews.product_id`.
- Each subscription plan references one catalog box and stores its own price. The box item rows supply the plan contents. Subscriptions store their subtotal, delivery fees and total.
- A payment transaction or refund targets exactly one order or subscription. A pending hosted checkout can store a resume URL in `payment_transactions.payment_url`. The application clears the URL on a terminal payment event.
- The `cooked_food` category key identifies the cooked-food category across renames. PostgreSQL prevents that category from allowing shipping. Shipping details store the carrier name as text.
- Notifications can carry order and subscription IDs as context. The database enforces foreign keys for the notification recipient and the optional subscription delivery.
- The public voice-message QR lookup uses `voice_messages.uuid`. The table retains its integer primary key.

## Column defaults

Defaults are PostgreSQL expressions. Identity sequences are shown as serial columns in the diagrams.

| Table | Column | Default |
| --- | --- | --- |
| `activity_logs` | `id` | `nextval('activity_logs_id_seq'::regclass)` |
| `activity_logs` | `occurred_at` | `now()` |
| `addresses` | `id` | `nextval('addresses_id_seq'::regclass)` |
| `addresses` | `is_default` | `false` |
| `addresses` | `created_at` | `now()` |
| `addresses` | `updated_at` | `now()` |
| `box_items` | `id` | `nextval('box_items_id_seq'::regclass)` |
| `categories` | `id` | `nextval('categories_id_seq'::regclass)` |
| `categories` | `created_at` | `now()` |
| `categories` | `updated_at` | `now()` |
| `delivery_periods` | `id` | `nextval('delivery_periods_id_seq'::regclass)` |
| `delivery_settings` | `updated_at` | `now()` |
| `delivery_zones` | `id` | `nextval('delivery_zones_id_seq'::regclass)` |
| `delivery_zones` | `is_active` | `true` |
| `grandmas` | `id` | `nextval('grandmas_id_seq'::regclass)` |
| `grandmas` | `is_grandma_of_month` | `false` |
| `grandmas` | `created_at` | `now()` |
| `grandmas` | `updated_at` | `now()` |
| `notifications` | `id` | `nextval('notifications_id_seq'::regclass)` |
| `notifications` | `status` | `'unread'::notification_status` |
| `notifications` | `created_at` | `now()` |
| `order_items` | `id` | `nextval('order_items_id_seq'::regclass)` |
| `order_status_histories` | `id` | `nextval('order_status_histories_id_seq'::regclass)` |
| `order_status_histories` | `changed_at` | `now()` |
| `orders` | `id` | `nextval('orders_id_seq'::regclass)` |
| `orders` | `is_scheduled` | `false` |
| `orders` | `is_gift` | `false` |
| `orders` | `status` | `'pending'::order_status` |
| `orders` | `payment_status` | `'unpaid'::order_payment_status` |
| `orders` | `inventory_held` | `false` |
| `orders` | `created_at` | `now()` |
| `orders` | `updated_at` | `now()` |
| `otp_challenges` | `id` | `nextval('otp_challenges_id_seq'::regclass)` |
| `otp_challenges` | `attempt_count` | `0` |
| `otp_challenges` | `created_at` | `now()` |
| `payment_methods` | `id` | `nextval('payment_methods_id_seq'::regclass)` |
| `payment_methods` | `is_active` | `true` |
| `payment_transactions` | `id` | `nextval('payment_transactions_id_seq'::regclass)` |
| `payment_transactions` | `status` | `'pending'::payment_transaction_status` |
| `payment_transactions` | `created_at` | `now()` |
| `payment_transactions` | `updated_at` | `now()` |
| `permissions` | `id` | `nextval('permissions_id_seq'::regclass)` |
| `product_images` | `id` | `nextval('product_images_id_seq'::regclass)` |
| `products` | `id` | `nextval('products_id_seq'::regclass)` |
| `products` | `created_at` | `now()` |
| `products` | `updated_at` | `now()` |
| `recipes` | `id` | `nextval('recipes_id_seq'::regclass)` |
| `recipes` | `created_at` | `now()` |
| `recipes` | `updated_at` | `now()` |
| `refresh_tokens` | `id` | `nextval('refresh_tokens_id_seq'::regclass)` |
| `refresh_tokens` | `created_at` | `now()` |
| `refunds` | `id` | `nextval('refunds_id_seq'::regclass)` |
| `reviews` | `id` | `nextval('reviews_id_seq'::regclass)` |
| `reviews` | `created_at` | `now()` |
| `reviews` | `updated_at` | `now()` |
| `seasons` | `id` | `nextval('seasons_id_seq'::regclass)` |
| `seasons` | `created_at` | `now()` |
| `seasons` | `updated_at` | `now()` |
| `shipping_countries` | `id` | `nextval('shipping_countries_id_seq'::regclass)` |
| `shipping_countries` | `is_active` | `true` |
| `subscription_cancellation_requests` | `id` | `nextval('subscription_cancellation_requests_id_seq'::regclass)` |
| `subscription_cancellation_requests` | `status` | `'pending'::cancellation_request_status` |
| `subscription_deliveries` | `id` | `nextval('subscription_deliveries_id_seq'::regclass)` |
| `subscription_deliveries` | `status` | `'scheduled'::subscription_delivery_status` |
| `subscription_deliveries` | `updated_at` | `now()` |
| `subscription_plans` | `id` | `nextval('subscription_plans_id_seq'::regclass)` |
| `subscription_plans` | `created_at` | `now()` |
| `subscription_plans` | `updated_at` | `now()` |
| `subscriptions` | `id` | `nextval('subscriptions_id_seq'::regclass)` |
| `subscriptions` | `status` | `'pending_payment'::subscription_status` |
| `subscriptions` | `created_at` | `now()` |
| `subscriptions` | `updated_at` | `now()` |
| `system_settings` | `id` | `1` |
| `system_settings` | `currency` | `'SYP'::character varying` |
| `system_settings` | `updated_at` | `now()` |
| `users` | `id` | `nextval('users_id_seq'::regclass)` |
| `users` | `role` | `'customer'::user_role` |
| `users` | `status` | `'active'::user_status` |
| `users` | `created_at` | `now()` |
| `users` | `updated_at` | `now()` |
| `voice_messages` | `id` | `nextval('voice_messages_id_seq'::regclass)` |
| `voice_messages` | `created_at` | `now()` |
| `voice_messages` | `updated_at` | `now()` |
