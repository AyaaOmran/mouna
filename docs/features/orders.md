# Orders and scheduling

## 1. Feature overview

Customers preview and create orders. Regular and scheduled orders are this feature. Shipping, events, and gifts add details documented beside it.

## 2. Scope

In: preview, create, list, detail, customer cancel, admin list and fulfillment for every order type, plus authenticated Socket.IO order-status monitoring. Shipping-specific fields are in the shipping feature. Event fields are in the events feature. Gift fields are in the gifts feature.

## 3. User roles

Customer for own orders. Admin with an `orders.*` key for admin routes.

## 4. Permissions

`orders.view` for reads; `orders.accept_reject`, `orders.update_status`, `orders.cancel`, and `orders.manage_payment_shipping` for the matching mutations. Customer ownership otherwise. See [USER_ROLES_AND_PERMISSIONS.md](../product/USER_ROLES_AND_PERMISSIONS.md).

## 5. Business rules

Follow BUSINESS_LOGIC and STATE_MACHINES. The status set is `pending`, `confirmed`, `preparing`, `ready`, `out_for_delivery`, `delivered`, `cancelled`. Every created order starts `pending` / `unpaid`; creation does not confirm, mark paid, or create a `PaymentTransaction`. Reserve stock in the creation transaction. Insufficient stock before reservation is `422 ORDER_VALIDATION_FAILED` (`OUT_OF_STOCK` in details); a concurrent last-unit conflict during creation is `409 OUT_OF_STOCK`.

`can_cancel` is computed from status only (`pending` for customers; admin thereafter). `cancel_deadline` is always `null` in v1. Scheduling: both `delivery_date` and `delivery_period_id` or neither; one alone is `422 ORDER_VALIDATION_FAILED` (`SCHEDULING_INCOMPLETE`). Any cart with a `made_to_order` item requires both scheduling fields (`SCHEDULING_REQUIRED` when both are omitted). `is_scheduled` is backend-derived. Shipping orders require `preferred_send_date` and electronic `payment_method_id` on create (not on preview). Monetary totals use `ROUND_HALF_UP` to two decimals. A ready-only order with no scheduling fields gets the nearest deliverable date and its first qualifying period under ADR-021. There is no `awaiting_payment` status and no order payment deadline.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

`PATCH /admin/orders/{orderId}` requires `orders.manage_payment_shipping`. The body is `AdminOrderUpdate`: optional `delivery_responsible_note` (string, empty string, or null, maximum 500) and/or `payment_status: paid`. At least one of those fields is required. `payment_status: paid` is accepted only for an `unpaid` `cash_on_delivery` order whose status is `pending` or `confirmed`. A pending cash order becomes `confirmed` / `paid`, with one `OrderStatusHistory` row (`changed_by` is the admin) and the existing Arabic order-confirmation notification. A confirmed cash order becomes `paid` and keeps `confirmed`, with no extra history row and no status notification. Any other status, a non-cash method, or an order that is not `unpaid` returns `409 CONFLICT`. A note-only change does not notify the customer and does not write history. Successful changes write activity actions `order.delivery_note.update` and/or `order.payment.mark_paid` in the same transaction as the order row. This path does not call `OrderPaymentService.confirmPaid`.

`POST /admin/orders/{orderId}/approve` requires `orders.accept_reject` and has no body. It accepts only a regular order with `status = pending`, `payment_status = unpaid`, and `payment_method.type = cash_on_delivery`. Success sets `status = confirmed`, leaves `payment_status = unpaid`, inserts one `OrderStatusHistory` row (`changed_by` is the admin, `note` is null), creates one `order_status_changed` notification with the Arabic copy `تم تأكيد طلبك، وسيتم البدء بتجهيزه قريباً.`, and records activity `order.approve`. Any other status, payment status, order type, or payment method returns `409 INVALID_STATE_TRANSITION`. An electronic order already moved to `confirmed` by the payment webhook is not approved here. This path does not call `OrderPaymentService.confirmPaid` and does not reuse the payment-success notification.

`POST /admin/orders/{orderId}/reject` requires `orders.accept_reject` and `RequiredReasonRequest` (`reason` string, length 1–1000, no additional properties). It accepts only `status = pending`. Success sets `status = cancelled`, stores the reason in `cancel_reason`, restores stock through `ProductsService.restoreStockForOrder` only when `inventory_held` is true, then sets `inventory_held = false`. It inserts one history row (`status = cancelled`, `changed_by` is the admin, `note` is null, matching customer cancellation, which keeps the reason on the order), creates one `order_rejected` notification `نعتذر، لم نتمكن من قبول طلبك. سبب الرفض: {reason}`, and records activity `order.reject`. A non-pending order returns `409 INVALID_STATE_TRANSITION`. Both mutations take one transaction: pessimistic order lock, validation, optional stock restoration, order update, history, notification, and activity log.

`POST /admin/orders/{orderId}/cancel` requires `orders.cancel` and the same `RequiredReasonRequest`. It accepts only `status = pending` or `status = confirmed`, and only when `payment_status` is not `refunded`. Success sets `status = cancelled`, stores the reason in `cancel_reason`, and leaves `payment_status` unchanged. It does not create a `Refund` and does not call `OrderPaymentService`. It restores stock through `ProductsService.restoreStockForOrder` only when `inventory_held` is true, then sets `inventory_held = false`. It inserts one history row (`status = cancelled`, `changed_by` is the admin, `note` is null), creates one `order_status_changed` notification `تم إلغاء طلبك من قبل الإدارة. سبب الإلغاء: {reason}`, and records activity `order.cancel`. Any other status, including a second cancel, and a refunded order return `409 INVALID_STATE_TRANSITION` with `لا يمكن إلغاء الطلب في هذه الحالة`. The mutation takes one transaction: pessimistic order lock, validation, optional stock restoration, order update, history, notification, and activity log. A paid `confirmed` order may be cancelled and stays `paid`. Recording that refund remains `POST /admin/orders/{orderId}/refunds`, which is not this endpoint. Admin rejection of a `pending` order is unchanged, so both rejection and cancellation can cancel a `pending` order.

`POST /admin/orders/{orderId}/status` requires `orders.update_status` and `OrderStatusUpdateRequest`. `status` is required and is one of `preparing`, `ready`, `out_for_delivery`, or `delivered`. `note` is an optional string of at most 1000 characters; an omitted note is stored as null, and a supplied note, including an empty string, is stored unchanged. Additional properties are rejected. The only accepted move is one step forward: `confirmed → preparing → ready → out_for_delivery → delivered`. The same path applies to regular, event, gift, and scheduled orders. A cash order that is already `confirmed` may advance while `payment_status` remains `unpaid`. `payment_status = refunded` returns `409 INVALID_STATE_TRANSITION`. For `order_type = shipping` only, moving to `out_for_delivery` also requires a persisted `order_shipping_details.tracking_number` whose length is 1–100, which is the required field of `ShipmentInput`. A checkout shipping row, a company name without a tracking number, or an empty tracking number is not a recorded shipment. Regular and event orders do not require a shipping-details row or tracking number. This endpoint does not create a shipment and does not accept shipment fields. `preparing`, `ready`, and `delivered` do not require one. There is no separate shipment table; `OrderShippingDetail.tracking_number` and the optional `shipping_company_name` are the stored shipment fields (`DATABASE_DESIGN.md`). Success takes one transaction: pessimistic order lock, validation, order update, one `OrderStatusHistory` row, one `order_status_changed` notification, and activity `order.status.update`. The history row's `status` is the new status, `changed_by` is the admin, and `note` is the supplied note. The table has no previous-status column; the previous status is the locked order status that authorized the step. Notification copy is `بدأنا بتحضير طلبك.` for `preparing`, `طلبك أصبح جاهزاً.` for `ready`, `طلبك أصبح في الطريق إليك.` for `out_for_delivery`, and `تم تسليم طلبك. نتمنى أن تنال منتجاتنا إعجابك.` for `delivered`. The admin note is not included in the notification. The gateway emits `order.status.updated` after the history transaction commits (ADR-016, `docs/api/REALTIME.md`).

`PUT /admin/orders/{orderId}/shipment` requires `orders.manage_payment_shipping` and `ShipmentInput`. `tracking_number` is required (string, length 1–100) and always replaces the stored value. `shipping_company_name` is optional and nullable (string, maximum 100): omitting the property preserves the stored value, `null` clears it, and a supplied string, including an empty string, is stored unchanged. Additional properties are rejected. The path accepts only `order_type = shipping`. A missing order or a missing `order_shipping_details` row returns `404 NOT_FOUND`. A non-shipping order returns `409 INVALID_STATE_TRANSITION` with `لا يمكن تسجيل بيانات الشحنة لهذا النوع من الطلبات.`. The endpoint does not create a shipping-details row, does not restrict order status, does not change status, and does not modify recipient or checkout shipping fields. There is no notification. Success takes one transaction: pessimistic order lock, load the existing details row, write tracking (and company name when provided), and activity `order.shipment.update`. After commit the response is the admin order detail. Recording a tracking number of length 1–100 is what later allows `POST /admin/orders/{orderId}/status` to move a shipping order `ready → out_for_delivery`. Regular and event orders do not use this path.

`POST /admin/orders/{orderId}/refunds` requires `orders.manage_payment_shipping` and `RefundInput` (`amount` greater than zero with at most two decimal places, `reason` length 1–1000, no additional properties). It records a manual refund already handled outside the system and does not call a payment gateway. Success is HTTP 201 with the `Refund` object (IDs as strings). Multiple refund rows may belong to one order. Electronic eligibility is the sum of `succeeded` `PaymentTransaction` amounts for the order; pending and failed transactions are ignored. Cash-on-delivery eligibility is `order.total_amount` only when `payment_status` is `paid` or `refunded`. An unpaid cash order has no eligible amount. A cash order that also has succeeded electronic transactions returns `409 CONFLICT`. A requested amount above the remaining eligible balance (eligible minus every existing `Refund` amount, compared in integer cents) returns `409 CONFLICT` with `مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي`. `payment_status` becomes `refunded` only when cumulative refunds equal the eligible amount; a partial refund leaves `payment_status` unchanged. There is no `partially_refunded` value. A succeeded electronic capture may be refunded even if `payment_status` is still `unpaid`. Recording a refund does not change fulfillment status, does not reopen a cancelled order, and does not send a notification. Success takes one transaction: pessimistic order lock, load payment method, succeeded transactions, and existing refunds, insert the `Refund` (`recorded_by` is the admin), optionally set `payment_status = refunded`, and activity `refund.create` on the refund row.

## 6. User workflows

Preview, create, pay (electronic), admin approve or reject, fulfillment steps, customer or admin cancel. A client may subscribe to its authorized order room and receives a post-commit status update; it re-fetches REST state after reconnecting.

## 7. Related entities

Order, OrderItem, OrderStatusHistory, Product, Address, DeliveryPeriod, DeliveryZone.

`OrderItem` stores `product_name` as a snapshot of `products.name` at order creation (ADR-028, O1). `Order` stores `cancel_reason` only for rejection and cancellation reasons; there is no `reject_reason` (ADR-028, O2).

## 8. Related endpoints

`POST /orders/preview`, `GET/POST /orders`, `GET /orders/{orderId}`, `POST /orders/{orderId}/cancel`, and the `/admin/orders` routes in the endpoint list.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Preview uses OpenAPI `CheckoutRequest` (no `payment_method_id`). Create uses `CreateOrderRequest` (`payment_method_id` required for every order type). Quantity is a positive decimal. Date and scheduling rules are in BUSINESS_LOGIC and ADR-021.

## 10. Security requirements

Customer queries constrain `customer_id`. Price and stock are server-side. Admin note fields are omitted from the customer payload. Socket.IO handshake and room subscription enforce the same customer ownership or `orders.view` authorization; the socket accepts no order-changing command.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Order creation target is p95 under 800 ms excluding the gateway. Lock products in id order. The gateway is not called inside this transaction. List queries use `page`/`limit` and a stable sort ending with `id`.

The `(order_id, changed_at, id)` index supports the timeline in customer and admin detail requests. Migration `1796002000015` builds the index concurrently so writes can continue during the build.

## 12. Background jobs

None for orders. A committed status update emits the documented Socket.IO event after commit; it is not a background job. Subscription expiry is owned by the subscriptions feature.

## 13. Edge cases

Cash orders stay `unpaid` until an admin records collection through `PATCH /admin/orders/{orderId}`. Recording that collection confirms a still-`pending` cash order and leaves an already `confirmed` cash order in `confirmed`. Admin approval of a pending unpaid regular cash order confirms it and leaves `payment_status = unpaid`. A second concurrent fulfillment request waits on the order row lock. It cannot repeat the locked step, and a request for a later step cannot apply until the locked status makes that step the next one. Repeating POST can create two orders. That limitation is accepted until an idempotency ADR. Last unit sold concurrently fails one request. A second concurrent rejection waits on the order row lock and does not restore stock again. Admin cancellation uses the same order lock. A second request sees `cancelled` and does not restore stock again. Cancelling a paid `confirmed` order leaves `payment_status` unchanged and does not insert a refund. Concurrent refund requests wait on the same order lock, so they cannot refund more than the remaining eligible amount.

## 14. Failure scenarios

`PRICE_CHANGED` (409, includes fresh preview) and both `OUT_OF_STOCK` paths leave no order row. Cancellation releases stock once. Customer cancel when not `pending` returns `409 INVALID_STATE_TRANSITION`. Admin approval of an ineligible order and admin rejection of a non-pending order return `409 INVALID_STATE_TRANSITION`. Admin cancellation of an order that is not `pending` or `confirmed`, or whose `payment_status` is `refunded`, returns `409 INVALID_STATE_TRANSITION` and writes nothing. An illegal fulfillment step, a refunded order, and `out_for_delivery` on a shipping order without a stored tracking number return `409 INVALID_STATE_TRANSITION` and write nothing. Recording shipment details for a non-shipping order returns `409 INVALID_STATE_TRANSITION` and writes nothing. A missing shipping-details row on a shipping order returns `404 NOT_FOUND` and does not create a row. A refund amount above the remaining eligible balance, an unpaid cash order, and a cash order that also has succeeded electronic transactions return `409 CONFLICT` and write nothing. A failure while restoring stock, writing the notification, or writing the activity row rolls the decision, fulfillment, shipment, admin-cancellation, or refund transaction back. A failed electronic attempt leaves the order `pending` / `unpaid` and does not create a second order.

## 15. Acceptance criteria

State transitions match STATE_MACHINES. Stock returns to the previous value after cancellation and after admin rejection when inventory was held. No endpoint or schema exposes `awaiting_payment`, `shipped`, `in_transit`, or `rejected`.

## 16. Testing requirements

Integration: reservation, release, illegal transition, customer isolation, concurrent last unit, and post-commit Socket.IO emission. Admin refunds: electronic and cash eligibility, partial vs full `payment_status`, cents math, concurrent remaining-balance, activity rollback, and no customer notification. E2E: cash regular order to confirmed, electronic order to paid and confirmed, authenticated subscription, and unauthorized room denial.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

In Progress. Stage 2 (1 December 2026): authenticated `POST /orders/preview` and `POST /orders` with shared checkout validation, nearest-slot assignment, `PRICE_CHANGED`, payment-method rules, and transactional create with stock reservation. Stage 3 batch 1 (1 December 2026): authenticated `GET /orders` and `GET /orders/{orderId}` for the owning customer (`OrderSummaryPage`, full `Order` mapping, `status_group` tabs, ownership 404). Stage 3 batch 2 (1 December 2026): authenticated `POST /orders/{orderId}/cancel` for `pending` orders only (`INVALID_STATE_TRANSITION` otherwise), optional `cancel_reason`, pessimistic order lock, idempotent stock release via `inventory_held`, and `cancelled` history row. Admin phase stage 1 (2 December 2026): `GET /admin/orders` and `GET /admin/orders/{orderId}` for `orders.view`. Admin phase stage 2 (2 December 2026): `PATCH /admin/orders/{orderId}` for the delivery note and cash collection, as described in the business rules. Admin phase stage 3 (2 December 2026): `POST /admin/orders/{orderId}/approve` and `POST /admin/orders/{orderId}/reject` for `orders.accept_reject`, as described in the business rules. Admin phase stage 4 (2 December 2026): `POST /admin/orders/{orderId}/status` for `orders.update_status`, as described in the business rules. Admin phase stage 5 (2 December 2026): `PUT /admin/orders/{orderId}/shipment` for `orders.manage_payment_shipping`, as described in the business rules. Admin phase stage 6 (2 December 2026): `POST /admin/orders/{orderId}/cancel` for `orders.cancel`, as described in the business rules. Admin phase stage 7 (2 December 2026): `POST /admin/orders/{orderId}/refunds` for `orders.manage_payment_shipping`, as described in the business rules. Realtime order monitoring is implemented under ADR-016.

## 18. Progress

Realtime status monitoring: `/orders` uses the shared Socket.IO transport and checks active account status, customer ownership or the admin order-detail permission before joining an order room and before each status delivery. Migration `1796002000014` publishes committed status history changes. See [REALTIME.md](../api/REALTIME.md) for the frontend connection and REST recovery flow.

Database layer: forward migration `1796002000004-CreateOrdersTables` creates `orders`, `order_items`, `order_shipping_details`, `order_event_details`, `order_gift_details`, and `order_status_histories` with the documented enums, foreign keys, CHECK constraints, and indexes. Matching entities are registered in `OrdersModule` via `TypeOrmModule.forFeature`; `OrdersModule` is imported in `AppModule` for Stage 2+ HTTP. PostgreSQL integration tests live in `test/orders-database.integration.spec.ts`.

Order creation (contract): same transaction inserts the order as `pending` / `unpaid`, reserves stock when applicable, and writes the initial `OrderStatusHistory` row for `pending`.

Database verification (recorded in `IMPLEMENTATION_PROGRESS.md`): `npx cross-env NODE_ENV=test MONAT_REQUIRE_DB=1 vitest run test/orders-database.integration.spec.ts` — **10/10 passed** on `mouna_test` (30 Nov 2026), including isolated migration reversibility.

Stage 2 HTTP: `OrdersModule` registers `OrdersController`, `OrderCheckoutService`, and `OrdersService`. Preview uses `ProductsService.loadForCheckoutPreview` (no locks). Create revalidates, checks `expected_total_amount`, validates the payment method, and persists the order in one transaction (`pending` / `unpaid`, `inventory_held` true only when at least one ready-product line reserved stock, initial `OrderStatusHistory`, detail tables). `prepare_start_date` is stored as `null` until an approved business formula exists. Full checkout integration/E2E on `mouna_test` remains pending when the local test database is configured.

Stage 3 batch 1 HTTP: `GET /orders` paginates with default `page=1`, `limit=20`, optional `status_group` (`all`, `in_progress`, `completed`, `cancelled_or_rejected`), filters `customer_id`, sorts `created_at DESC`, `id DESC`, and maps `OrderSummary` without admin-only fields. `GET /orders/{orderId}` enforces ownership and reuses `mapLoadedOrder` / `mapOrderToResponse` (`can_cancel`, `cancel_deadline: null`, `payment_transactions` and `refunds` for the owning order via customer-scoped payment and refund mappers, not the admin detail mappers).

Stage 3 batch 2 HTTP: `POST /orders/{orderId}/cancel` runs in one transaction with a pessimistic lock on the owning `pending` order, restores stock through `ProductsService.restoreStockForOrder` when `inventory_held` is true, clears `inventory_held`, sets `cancelled` with optional `cancel_reason`, inserts the timeline row, and returns the full `Order` response. Foreign or missing orders return `404 NOT_FOUND`; non-`pending` status (including a second cancel) returns `409 INVALID_STATE_TRANSITION`.

Admin phase stage 2 HTTP: `PATCH /admin/orders/{orderId}` locks the order with `pessimistic_write` and writes the note and/or cash payment, the conditional history row, the conditional confirmation notification, and the activity rows through one transaction manager. The response is the existing admin order detail. Payment webhook confirmation is unchanged.

Admin phase stage 3 HTTP: `POST /admin/orders/{orderId}/approve` and `POST /admin/orders/{orderId}/reject` each lock the order with `pessimistic_write` inside one transaction. Approval confirms a pending unpaid regular cash order and leaves it unpaid. Rejection cancels a pending order, stores `cancel_reason`, and restores stock through the existing product service only when `inventory_held` is true. History `note` stays null, matching the existing cancellation and payment history rows. The response is the admin order detail loaded after commit. Payment webhook confirmation is unchanged.

Admin phase stage 4 HTTP: `POST /admin/orders/{orderId}/status` locks the order with `pessimistic_write` and advances exactly one fulfillment step. For `order_type = shipping`, `out_for_delivery` reads `order_shipping_details` in that transaction and requires a non-empty `tracking_number` of at most 100 characters. Regular and event orders skip that check. The response is the admin order detail loaded after commit. Payment webhook confirmation, the shipment write route, customer order mapping, and `PaymentsModule` imports were not changed.

Admin phase stage 5 HTTP: `PUT /admin/orders/{orderId}/shipment` locks the order with `pessimistic_write`, requires an existing `order_shipping_details` row, writes `tracking_number` and optionally `shipping_company_name`, and records activity `order.shipment.update` in the same transaction. It does not create a details row, change status, or write a notification. The response is the admin order detail loaded after commit. Stage 4 status logic was not changed. Customer order mapping, `PaymentsModule` imports, admin cancel, and refunds were not changed.

Admin phase stage 6 HTTP: `POST /admin/orders/{orderId}/cancel` locks the order with `pessimistic_write`. It cancels a `pending` or `confirmed` order that is not `refunded`, stores `cancel_reason`, leaves `payment_status` unchanged, and restores stock through the existing product service only when `inventory_held` is true. It writes one history row, one `order_status_changed` notification, and activity `order.cancel` in that transaction. The response is the admin order detail loaded after commit. It does not create a refund or call `OrderPaymentService`. Admin rejection, fulfillment, shipment, customer cancellation, and the payment webhook were not changed.

Admin phase stage 7 HTTP: `POST /admin/orders/{orderId}/refunds` locks the order with `pessimistic_write`. `OrderRefundService` loads succeeded payment transactions and existing refunds through the same transaction manager, compares amounts in integer cents, inserts the `Refund`, and sets `payment_status = refunded` only when the cumulative total equals the eligible amount. Activity `refund.create` is written in that transaction. The HTTP 201 body is the refund mapper (`id`, `order_id`, and `recorded_by` as strings). No notification is sent. `OrdersModule` imports `OrderRefundModule` and does not import `PaymentsModule`. Admin cancel, fulfillment, shipment, and the payment webhook were not changed.

## 19. Known limitations

No production-capacity calendar. Staff move scheduled orders to preparing manually. No idempotency key on order creation. `order_status_histories` stores the new status only. `PUT /admin/orders/{orderId}/shipment` writes tracking only for shipping orders that already have a details row. Regular and event orders reach `out_for_delivery` without a shipping-details row.

## 1 December 2026 review-contract amendment (ADR-029)

The current contract is optional per-product/order-item reviews: submit any nonempty subset through POST /orders/{orderId}/reviews, once per item, before the first delivered timestamp plus 7 days. Each item has independent stars and an optional comment. Remaining items can be reviewed later within that window. Grandma ratings are removed. Earlier order-level review and grandma-aggregate descriptions in this historical document are superseded. Existing database code still requires a forward migration and implementation changes; this amendment does not claim feature verification.
