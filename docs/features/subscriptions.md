# Subscriptions

## 1. Feature overview

Customers buy a weekly or seasonal plan. Activation creates delivery rows. Cancellation is an admin decision with a manual refund amount and reason.

## 2. Scope

In: plans, subscribe, list, cancel request, admin deliveries. Out: putting deliveries into the orders table, stock decrement.

## 3. User roles

Public reads active plans. Customer manages own subscriptions. Admin with `subscriptions.*` keys manages plans, requests, and deliveries.

## 4. Permissions

`subscriptions.view` for reads; `subscriptions.manage_plans` for plan writes; `subscriptions.view_deliveries` for delivery reads; `subscriptions.update_delivery_status` for delivery status, cancellation decisions, and subscription refunds.

## 5. Business rules

Payment in full before activation. Fee is zone fee times delivery count. Subtotal snapshots the plan price. Each plan requires a linked box product (`box_id` → `boxes.product_id`); delivery contents come from that box's items, not a separate plan-contents table. Plan `price` is independent of the box product's catalog price. Weekly dates add 7 days. Seasonal dates add three calendar months, meaning one delivery per season. Admins may edit a delivery date. Approval of cancellation cancels remaining scheduled deliveries and records the refund amount and reason entered by the admin. Completion follows STATE_MACHINES.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Create `pending_payment`, pay, generate rows, remind, deliver, complete or cancel.

## 7. Related entities

SubscriptionPlan, Subscription, SubscriptionDelivery, SubscriptionCancellationRequest, Box, Address.

## 8. Related endpoints

Customer and admin subscription routes in the endpoint list.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Start date is not in the past. Address zone is active. Plan is available. Deliveries count is a positive integer.

## 10. Security requirements

Customer isolation. Plan price on the client is ignored.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Insert all delivery rows in the activation transaction. The count is a plan field, not an unbounded loop from the client.

## 12. Background jobs

Expire unpaid subscriptions. Reminder 24 hours before each delivery.

## 13. Edge cases

A seasonal plan may also point at a Season for catalog grouping. That link does not rebuild dates. Generated dates never shift for holidays, because there is no holiday calendar.

## 14. Failure scenarios

Payment after expiry does not activate. Missing SMS is irrelevant. Missing payment provider fails closed.

## 15. Acceptance criteria

Delivery count matches the plan. Customer cancel does not itself cancel the subscription. Admin approval does.

## 16. Testing requirements

Integration: date generation for both plan types, activation transaction, cancellation refund row, reminder skip.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

In Progress.

## 18. Progress

P1 database layer: migration `1796002000003-CreateSubscriptionPlansTable`, `SubscriptionPlan` entity, `SubscriptionsModule` entity registration (no `AppModule` import per G10). Integration tests in `test/subscription-plans-database.integration.spec.ts` — **10/10 passed** on `mouna_test` (30 Nov 2026, recorded in `IMPLEMENTATION_PROGRESS.md`).

P2 database layer: migration `1796002000005-CreateSubscriptionsTables` creates `subscriptions`, `subscription_deliveries`, and `subscription_cancellation_requests` with the documented enums, foreign keys, CHECK constraints, and indexes. Matching entities (`Subscription`, `SubscriptionDelivery`, `SubscriptionCancellationRequest`) are registered alongside `SubscriptionPlan` in `SubscriptionsModule` (`TypeOrmModule.forFeature` only; not imported in `AppModule` per G10). PostgreSQL integration tests in `test/subscriptions-database.integration.spec.ts` — **15/15 passed** on `mouna_test` (30 Nov 2026), including isolated migration reversibility.

No subscription HTTP APIs, activation/cancellation business logic, background jobs, or feature E2E tests. The feature is not **Verified**.

## 19. Known limitations

No automatic proration. No stock reservation. No gift.
