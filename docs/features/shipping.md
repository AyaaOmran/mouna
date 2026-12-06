# Shipping orders

## 1. Feature overview

International shipping orders use the order machine with shipping details, a fixed country fee, and electronic payment before admin confirmation.

## 2. Scope

In: shipping detail fields and shipment tracking. Out: per-country product eligibility, weight-based fees, carrier API integration, and shipping-company account management.

## 3. User roles

Customer creates and pays. Admin with `orders.accept_reject` confirms or rejects. Admin with `orders.manage_payment_shipping` records the company name, tracking number, and payment status.

## 4. Permissions

`orders.view`, `orders.accept_reject`, and `orders.manage_payment_shipping`. Country and fee data is seeded; there is no `delivery` key.

## 5. Business rules

Items must have `channel_shipping`. Cooked food cannot. The fee is the active country's fixed fee, snapshotted on the order. New shipping checkout requires `shipping_country_id` and `shipping_city_id`; free-text `recipient_city` is not accepted on input. The server validates that the city is active and belongs to the selected country, then stores `shipping_city_id` and snapshots the city name into `recipient_city`. Legacy rows may have `shipping_city_id = null` with a free-text `recipient_city` that is kept for display. Gift is allowed; for a shipping gift the parcel recipient comes from shipping details (local gift recipient fields are rejected). Payment is electronic and must succeed before confirmation. The path is `pending` → `confirmed` → `preparing` → `ready` → `out_for_delivery` → `delivered`. `out_for_delivery` is the hand-over to the carrier. The admin records `shipping_company_name` and `tracking_number` as free text through `PUT /admin/orders/{orderId}/shipment` (`orders.manage_payment_shipping`). That write is allowed at any existing status when `order_type = shipping` and the `order_shipping_details` row already exists. A missing details row is `404 NOT_FOUND`; the row is not created. Omitting `shipping_company_name` preserves the stored value, `null` clears it, and a supplied string, including `""`, is stored unchanged. `tracking_number` is required on every successful PUT and always replaces the stored value. Replacing an existing tracking number is allowed. The write does not change order status and does not create a notification. Activity is `order.shipment.update`. A persisted tracking number of length 1–100 is required before `POST /admin/orders/{orderId}/status` can move `ready → out_for_delivery`. A company name without a tracking number is not a recorded shipment.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Create `pending` / `unpaid`. The customer pays through `POST /payments`. Admin confirms only when `paid`, or rejects from `pending`. Staff record company and tracking through `PUT /admin/orders/{orderId}/shipment`, then move the order through fulfillment. Tracking must already be stored before `out_for_delivery`.

## 7. Related entities

Order, OrderShippingDetail, ShippingCountry, ShippingCity.

## 8. Related endpoints

Order routes plus `PUT /admin/orders/{orderId}/shipment`. Public `GET /shipping-countries` and `GET /shipping-countries/{id}/cities`.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Recipient name, phone, address, preferred send date, `shipping_country_id`, and `shipping_city_id` are required on new shipping checkout. Country must be active (`COUNTRY_NOT_SUPPORTED`). City must exist and be active (`SHIPPING_CITY_NOT_FOUND`) and belong to the selected country (`CITY_COUNTRY_MISMATCH`). Tracking number is free text.

## 10. Security requirements

Shipping-detail updates require `orders.manage_payment_shipping`. Customers see tracking on their own order only.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Same as orders. The shipment write uses the existing order pessimistic lock; it does not add a second lock.

## 12. Background jobs

None. Shipping orders have no payment deadline and no expiry job.

## 13. Edge cases

Rejecting from `pending` releases stock and creates no refund. An unpaid order cannot be confirmed.

## 14. Failure scenarios

An unsupported country is 422 (`COUNTRY_NOT_SUPPORTED`). Unknown/inactive shipping city or city/country mismatch are 422 under `ORDER_VALIDATION_FAILED`. Payment after cancellation is a no-op success that does not reopen the order; staff record a manual refund.

## 15. Acceptance criteria

A shipping order cannot move to `confirmed` while `unpaid`. It cannot use `shipped` or `in_transit`. `shipping_company_name` is stored without a company table. New orders persist `shipping_city_id` and derived `recipient_city`; legacy null `shipping_city_id` rows remain readable.

## 16. Testing requirements

Integration: paid guard on confirmation, state path, fee snapshot, free-text company, rejection release, shipping city membership and inactive/unknown city codes, legacy null `shipping_city_id` read path.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

In Progress.

## 18. Progress

Phase 6 (2026-12-06): checkout requires `shipping_city_id`; migration adds nullable `order_shipping_details.shipping_city_id`; responses include the field additively. Full suite verification recorded in `IMPLEMENTATION_PROGRESS.md`.

Phase 7 (2026-12-06): cascading locations finish — Swagger 3.6.0, docs consistency, frontend handoff; no shipping behavior change.

## 19. Known limitations

One fee per country. No carrier API. No shipping-company accounts. Legacy orders keep free-text `recipient_city` with null `shipping_city_id` (no backfill).
