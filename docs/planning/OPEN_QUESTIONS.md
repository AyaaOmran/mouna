# Open questions

These items are unresolved. Do not invent values for them during implementation.

| Id | Question | Why it matters | Recommendation | Impact |
|---|---|---|---|---|
| Q1 | Which payment gateway? | Webhook signatures and `gateway_action` differ by vendor. | Keep `PaymentGateway` and a fake adapter until you name the vendor. | Live payments stay unavailable. |
| Q2 | Which SMS provider? | OTP delivery cannot leave the lab without one. | Keep `SmsSender`. Fail closed when unset. | Registration SMS does not send. |
| Q3 | Production file storage? | Images and audio need a durable store. | Local disk only in development. | Production uploads are blocked. |
| Q4 | CI provider and host? | CD, backups, and the real pipeline need a host. | Keep the provider-neutral CI document. Do not adopt the scaffold GitHub Actions file until you say so. | No deploy automation. |
| Q5 | Password minimum length and phone format? | Validation is incomplete. | Require a non-empty password that matches confirmation, and store the phone as verified. Add length and E.164 only after you choose them. | Weak passwords are not additionally rejected. |
| Q6 | Argon2id memory and time cost? | Hash strength depends on the parameters. | Use the current OWASP Password Storage Cheat Sheet figures at implementation and record them in the progress log. | A wrong guess is avoided. |
| Q7 | How is the cooked-food category identified? | Shipping must be rejected for cooked food, and category names are editable. | Add `Category.allows_shipping` only if you approve that column. Until then, do not match on the Arabic name. | The shipping-channel check needs this answer before products are verified. |
| Q8 | Upload size and MIME allow list? | File safety. | Decide the cap and types with the storage vendor. | Upload endpoint stays incomplete for production. |
| Q11 | Should delivered-and-refunded lines leave the dues report? | The concept counts delivered goods and does not mention refunds. | Leave refunds in the report until you decide. | Dues can include refunded value. |
| Q13 | Health endpoint? | The endpoint list has no health route. | Probe `GET /settings/public` until you approve a health route. | CD smoke check uses a public settings route. |
| Q16 | "Preparation due or approaching" window? | `spec §14` names the follow-up list but gives no number. | Use the same 7-day window as upcoming deliveries until you set a separate one. | Dashboard query has a documented default. |
| Q22 | When does `GET /delivery/availability` apply `product_ids` to `min_date`? | Swagger and ADR-021 require the longest `lead_time_days` among requested products. **Current behavior (temporary):** query `product_ids` is validated (format, max 50) but **ignored** for lead time; the service always passes `maxLeadTimeDays = 0`. This is not full product-specific availability. | After Catalog exists, implement `ProductLeadTimeResolver` in `DeliveryModule` (read `Product.lead_time_days`, max over ids), pass the result into `computeDeliveryAvailability`, add tests with real product data, then mark delivery reference **Verified** for availability. | Made-to-order checkout and scheduling must not treat availability responses as product-accurate until this is closed. |

The standalone Claude audit report was not supplied. Findings that the OpenAPI file already lists were checked against the concept and the ERD. Items closed by the ADRs are not repeated here.

## Resolved questions

| Id | Decision | Recorded in |
|---|---|---|
| Q9 | Dashboard home blocks are capped, not paginated: latest 10 orders and the next 7 days of deliveries capped at 20. There is no payment-deadline list. | ADR-022, ADR-020, `dashboard.md` |
| Q10 | Arabic is the only product language. There is no customer language preference and no job locale. | ADR-017, `BUSINESS_LOGIC.md` |
| Q12 | Cash on delivery is not marked paid automatically at `delivered`; an admin marks it when cash is collected. | `BUSINESS_LOGIC.md`, ADR-013 |
| Q14 | Reuse `PATCH /admin/orders/{orderId}` with optional `payment_status: paid`, valid only for cash-on-delivery orders. | ADR-013, `swagger.yaml` |
| Q15 | Product holders may read category and season reference lists; writes use `products.create_edit`. | ADR-019, `USER_ROLES_AND_PERMISSIONS.md`, `swagger.yaml` |
| Q17 | Payment keeps `order_id`; the order row is created `pending` / `unpaid` first, and payment is taken inside Checkout. | ADR-020 |
| Q18 | Nearest delivery date uses the fixed rule in ADR-021: every day is deliverable, subject to `min_preparation_hours` and the longest lead time. | ADR-021 |
| Q19 | One review per delivered order; grandma and product ratings derive from delivered-order ratings; comments are not listed publicly; subscription deliveries are not reviewable. | ADR-018 |
| Q20 | Delivery zones, periods, countries, and settings are seeded; there is no delivery-admin CRUD. | ADR-021 |
| Q21 | System settings and payment methods are seeded and read-only; there is no settings page. | `spec §26`, ADR-021, `super-admin.md` |
