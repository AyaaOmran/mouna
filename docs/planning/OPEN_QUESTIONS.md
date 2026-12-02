# Open questions

These items are unresolved. Do not invent values for them during implementation.

| Id | Question | Why it matters | Recommendation | Impact |
|---|---|---|---|---|
| Q1 | Which payment gateway? | Webhook signatures and `gateway_action` differ by vendor. | Keep `PaymentGateway` and a fake adapter until you name the vendor. | Live payments stay unavailable. |
| Q2 | Which SMS provider? | OTP delivery cannot leave the lab without one. | Keep `SmsSender`. Fail closed when unset. | Registration SMS does not send. |
| Q4 | CI provider and host? | CD, backups, and the real pipeline need a host. | Keep the provider-neutral CI document. Do not adopt the scaffold GitHub Actions file until you say so. | No deploy automation. |
| Q5 | Password minimum length and phone format? | Validation is incomplete. | Require a non-empty password that matches confirmation, and store the phone as verified. Add length and E.164 only after you choose them. | Weak passwords are not additionally rejected. |
| Q6 | Argon2id memory and time cost? | Hash strength depends on the parameters. | Use the current OWASP Password Storage Cheat Sheet figures at implementation and record them in the progress log. | A wrong guess is avoided. |
| Q7 | How is the cooked-food shipping prohibition preserved when category names and `allows_shipping` are editable? | Shipping must be rejected for cooked food. | The user approved `Category.allows_shipping`; initial cooked food is false and pantry and boxes are true. Do not identify categories by their editable Arabic name. | Product-side shipping enforcement still needs this answer before products are verified. |
| Q11 | Should delivered-and-refunded lines leave the dues report? | The concept counts delivered goods and does not mention refunds. | Leave refunds in the report until you decide. | Dues can include refunded value. |
| Q13 | Health endpoint? | The endpoint list has no health route. | Probe `GET /settings/public` until you approve a health route. | CD smoke check uses a public settings route. |
| Q16 | "Preparation due or approaching" window? | `spec §14` names the follow-up list but gives no number. | Use the same 7-day window as upcoming deliveries until you set a separate one. | Dashboard query has a documented default. |
| Q22 | When does `GET /delivery/availability` apply `product_ids` to `min_date`? | Swagger and ADR-021 require the longest `lead_time_days` among requested products. **Current behavior (temporary):** query `product_ids` is validated (format, max 50) but **ignored** for lead time; the service always passes `maxLeadTimeDays = 0`. This is not full product-specific availability. | After Catalog exists, implement `ProductLeadTimeResolver` in `DeliveryModule` (read `Product.lead_time_days`, max over ids), pass the result into `computeDeliveryAvailability`, add tests with real product data, then mark delivery reference **Verified** for availability. | Made-to-order checkout and scheduling must not treat availability responses as product-accurate until this is closed. |
| Q23 | What is the approved launch value for `SystemSetting.commission_rate`, and when will the settings be persisted in other environments? | The user delegated the subscription payment deadline choice; 30 minutes was selected and stored in `mouna_dev`. The platform owner will set commission; the rate remains undecided and NULL. The user deferred Super Admin dashboard updates to future work and directed that Swagger remain unchanged. | Obtain the commission rate separately and persist the deadline in other environments. A future dashboard update requires a separately agreed API contract, permission and audit behavior. Each consumer must fail clearly when its required setting is `NULL`, without using Swagger examples as defaults. | Dues reporting requires an approved, persisted commission rate. Dashboard commission updates are deferred. |

The standalone Claude audit report was not supplied. Findings that the OpenAPI file already lists were checked against the concept and the ERD. Items closed by the ADRs are not repeated here.


## Resolved questions

| Id | Decision | Recorded in |
|---|---|---|
| Q29 | The owner approved deletion of old order-level reviews while the project is in development. | `1796002000010-ConvertReviewsToOrderItems` |
| Q31 | Count distinct delivered regular orders containing each product. | Dev2 public catalog implementation plan |
| Q32 | An active product in a hidden category returns 404 on public detail. | Dev2 public catalog implementation plan |
| Q3 | Amazon S3 object storage for production images and audio through the storage port; local disk remains development-only. Shared storage and product image upload are implemented; voice upload integration remains pending. | ADR-026, `swagger.yaml` |
| Q8 | Product images: JPEG, PNG, WebP up to 5 MiB each. Grandma audio: MP3, M4A up to 20 MiB each. Validate actual file type and size. Image upload is implemented; voice upload integration remains pending. | ADR-026, `swagger.yaml` |
| Q3 | Amazon S3 object storage for production images and audio through the storage port; local disk remains development-only. Upload implementation is pending. | ADR-026, `swagger.yaml` |
| Q8 | Product images: JPEG, PNG, WebP up to 5 MiB each. Grandma audio: MP3, M4A up to 20 MiB each. Validate actual file type and size. Upload implementation is pending. | ADR-026, `swagger.yaml` |
| Q9 | Dashboard home blocks are capped, not paginated: latest 10 orders and the next 7 days of deliveries capped at 20. There is no payment-deadline list. | ADR-022, ADR-020, `dashboard.md` |
| Q10 | Arabic is the only product language. There is no customer language preference and no job locale. | ADR-017, `BUSINESS_LOGIC.md` |
| Q12 | Cash on delivery is not marked paid automatically at `delivered`; an admin marks it when cash is collected. | `BUSINESS_LOGIC.md`, ADR-013 |
| Q14 | Reuse `PATCH /admin/orders/{orderId}` with optional `payment_status: paid`, valid only for cash-on-delivery orders. | ADR-013, `swagger.yaml` |
| Q15 | Product holders may read category and season reference lists; writes use `products.create_edit`. | ADR-019, `USER_ROLES_AND_PERMISSIONS.md`, `swagger.yaml` |
| Q17 | Payment keeps `order_id`; the order row is created `pending` / `unpaid` first, and payment is taken inside Checkout. | ADR-020 |
| Q18 | Nearest delivery date uses the fixed rule in ADR-021: every day is deliverable, subject to `min_preparation_hours` and the longest lead time. | ADR-021 |
| Q19 | Optional per-product reviews in delivered orders within seven days of delivery; product-only aggregate, no grandma ratings. Comments are not listed publicly; subscription deliveries are not reviewable. Supersedes ADR-018. | ADR-029 |
| Q7 | The intended rule is that the seeded cooked-food category permanently disallows shipping, including after a rename. Admins can continue editing shipping eligibility for other categories. Enforcement is deferred at the user's request. | [DEV2 pending tracker](DEV2-PENDING.md) |
| Q20 | Delivery zones, periods, countries, and settings are seeded; there is no delivery-admin CRUD. | ADR-021 |
| Q21 | System settings and payment methods are seeded and read-only; there is no settings page. | `spec §26`, ADR-021, `super-admin.md` |
| U12 | `subscription_plans.box_id` references `boxes.product_id` (mandatory). Plan `price` is independent of the box catalog price. Plan contents derive from the linked box's `box_items`; no `SubscriptionPlanItem` table. `SubscriptionsModule` composition is engineering coordination only and does not block the plan schema. | ADR-027, `DATABASE_DESIGN.md`, `swagger.yaml`, `DEV2-ROADMAP.plan.md` |
| A-02 | Subscription plans do not have separate stored contents; they inherit the linked box's `box_items`. | ADR-027, `DATABASE_DESIGN.md`, `swagger.yaml` |
| C-04 | Partial order refunds are allowed. `payment_status` stays `paid` after a partial refund and becomes `refunded` only when cumulative refunds equal the full eligible amount. There is no `partially_refunded` enum. | `STATE_MACHINES.md`, `BUSINESS_LOGIC.md`, `swagger.yaml` |
| O1 | Persist `order_items.product_name` as a `varchar(200)` snapshot of `products.name` at order creation. | ADR-028, `DATABASE_DESIGN.md § OrderItem`, `swagger.yaml § OrderItem` |
| O2 | Use `orders.cancel_reason` as the only rejection/cancellation reason field; remove `reject_reason` from schema and API. | ADR-028, `DATABASE_DESIGN.md § Order`, `swagger.yaml § Order` |
