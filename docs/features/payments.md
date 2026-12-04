# Payments and refunds

## 1. Feature overview

Electronic payments and admin-recorded refunds. The gateway vendor is an interface. Payment is taken inside Checkout before the order is submitted; the order row exists first because `PaymentTransaction.order_id` is required (ADR-020).

## 2. Scope

In: start payment, poll status, webhook, admin refunds. Out: automatic gateway refunds and a chosen vendor.

## 3. User roles

Customer starts and reads own payments. Admin with `orders.manage_payment_shipping` or `subscriptions.update_delivery_status` records the matching refund. The gateway calls the webhook.

## 4. Permissions

Order refunds require `orders.manage_payment_shipping`. Subscription refunds require `subscriptions.update_delivery_status`. The webhook is public and authenticated by the adapter signature.

## 5. Business rules

Amount is computed by the server. Exactly one parent. Idempotent webhook. Cash is not a `PaymentTransaction`. An admin sets cash `payment_status` to `paid`. Refund amount is admin-entered and cannot exceed the captured total.

A successful payment sets `payment_status = paid` and confirms an eligible pending order. A failed attempt records `failed` and leaves the order `pending` / `unpaid`. The order `payment_status` has no `failed` value.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Create a pending transaction after the order or subscription row exists. A hosted checkout URL is returned as `payment_url` and `gateway_action.payment_url`. Repeating `POST /payments` with the same parent, method and amount while a stored hosted URL is available returns the same pending transaction with HTTP 200. A verified failure allows a new transaction. A pending attempt without a reusable URL remains locked for reconciliation.

The backend passes the configured `PAYMENT_RETURN_URL` to the adapter with the transaction ID in `payment_id`. The return page reads the status from `GET /payments/{paymentId}`. The signed gateway webhook updates payment state.

## 7. Related entities

PaymentMethod, PaymentTransaction, Refund, Order, Subscription.

## 8. Related endpoints

`POST /payments`, `GET /payments/{paymentId}`, `POST /payments/webhook`, `POST /admin/orders/{orderId}/refunds`, `POST /admin/subscriptions/{subscriptionId}/refunds`.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Payment method must be an active electronic method. For an order, the stored payment method must also be electronic. A null or non-electronic stored method returns `409 CONFLICT` and creates no `PaymentTransaction`. The request method may differ from the stored method. Subscription initiation is unchanged. Refund reason required. Amount positive and at most the paid total minus previous refunds.

## 10. Security requirements

Verify webhook signatures before writes. Customers can read only transactions whose parent they own. No card data is stored.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Webhook work is a short transaction. Do not call the gateway again while holding the row lock.

## 12. Background jobs

Only `expire-subscription` remains. Orders have no expiry job. The webhook is not queued.

## 13. Edge cases

A second pending transaction is allowed after `failed`. Two `succeeded` transactions for one parent are a 409. Late success after cancel does not change the parent status.

## 14. Failure scenarios

An unconfigured provider fails closed with 503 and a stable code `PAYMENT_PROVIDER_UNAVAILABLE`. An unsigned webhook returns 401.

## 15. Acceptance criteria

A successful payment never has a null parent. Replay does not double-apply. Refund XOR is enforced by the database. No order ever enters `awaiting_payment`.

## 16. Testing requirements

Integration: idempotent webhook, retry after failure, race with cancellation, refund check constraint, ownership. Use a fake gateway adapter.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

In Progress — database cluster, payment initiation/status/webhook, refund endpoints, and the mock gateway are implemented. A real provider and full verification remain pending.

## 18. Progress

The public `GET /payment-methods` reference endpoint uses the global guard's public metadata. The Redis-backed full E2E run passed 55 tests, with one opt-in auth throttling test skipped. The payment transaction and refund database cluster is implemented; payment and refund HTTP operations remain pending.

A provider-neutral `PaymentGateway` interface and an unconfigured implementation are registered in the payments module. With no provider, initiation fails closed with `PAYMENT_PROVIDER_UNAVAILABLE` and webhook verification rejects the request. Gateway unit tests passed 2/2 before the payment flow integration; full verification is being repeated.

The mock gateway is available in every environment when explicitly enabled with `PAYMENT_PROVIDER=mock` and a private `MOCK_PAYMENT_SECRET` of at least 32 characters. It applies a signed simulated success through the same webhook processing path, then returns HTTP 200 with the transaction, `payment_url: null`, and `gateway_action: { mock: true }`. The simulation marks eligible orders paid or activates eligible subscriptions without charging the customer. Use demo orders on any deployment with mock mode enabled.

`GET /payments/{paymentId}` is implemented with customer ownership checks against the associated order or subscription. A PostgreSQL-backed HTTP test passed for both parent types, foreign-customer isolation, authentication, invalid and missing IDs, and response projection.

## 20. Verification update (2026-12-03)

Migration `AddPaymentSessionUrl1796002000012` was applied to local `mouna_dev` and `mouna_test`; both report all 24 migrations applied. The full unit/integration suite passed 698/698 tests across 88 files on a fresh disposable local test database, and migration tests passed 14/14. Build, lint, API lint, migration drift check, and `git diff --check` passed. The Redis-backed E2E suite remains unverified because Redis and the Docker daemon are unavailable in the local environment. Payments remains In Progress; a real gateway and live provider redirect/reconciliation are still pending.

## 21. Response Id serialization (2026-12-05)

`PaymentStatusService` and admin subscription refund responses now emit Swagger `Id` fields as strings (`id`, `order_id`, `subscription_id`, `payment_method_id`, `recorded_by`), keeping nullable parents as JSON `null`. Order payment/refund mappers and PaymentMethod mappers were already correct. Targeted payments unit/integration tests (36) and `subscription-creation` E2E (19) passed; build and lint exited 0.

## 19. Known limitations

The live gateway still needs a vendor decision. Provider session expiration and recovery of pending rows without a checkout URL require provider reconciliation. Refunds are recorded outside the gateway.
