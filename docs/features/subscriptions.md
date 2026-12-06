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

Plan, customer subscription, and admin subscription HTTP request DTOs live in `src/modules/subscriptions/dto/`.

Start date is not in the past. Address zone is active. Plan is available. Deliveries count is a positive integer.

## 10. Security requirements

Customer isolation. Plan price on the client is ignored.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Insert all delivery rows in the activation transaction. The count is a plan field, not an unbounded loop from the client.

## 12. Background jobs

Expire unpaid subscriptions. Send one in-app reminder from 09:00 Asia/Damascus on the day before each scheduled delivery of an active subscription.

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

1 December 2026: Developer 2 reviewed the existing plan entity and migrations for Feature E on `feature/subscription-plans`. The schema already supplies the documented plan fields and links. See [the Feature E plan](../planning/plans/DEV2-SUBSCRIPTION-PLANS.plan.md).

Feature E implementation on the branch adds the public and admin plan routes, same-Grandma Box validation, permission checks, transaction-based activity logging, pagination, and referenced-plan deletion conflict handling. Focused service, PostgreSQL and HTTP tests passed. After fixing public metadata on checkout reference routes, the Redis-backed full HTTP suite passed 55 tests, with one opt-in auth throttling test skipped. Public plan reads use the plan's active status, including when its Grandma is unavailable.

The plan write now locks the linked product during ownership validation. PostgreSQL E2E coverage confirms the lock, price snapshot preservation and rollback on audit failure. The latest full E2E run passed 56 tests with one opt-in auth throttling test skipped.

Product update returns an Arabic validation error when an administrator tries to remove the box extension while a subscription plan references it. A PostgreSQL-backed HTTP test confirms this and confirms rollback on audit failure.

Plan input validation preserves JSON types and rejects null for the non-nullable image URL. Very large out-of-range page requests return an empty page. Shared validation and fallback HTTP errors now use Arabic messages. The full DB-backed E2E suite passed 56 tests with one opt-in auth throttling test skipped.

P1 database layer: migration `1796002000003-CreateSubscriptionPlansTable`, `SubscriptionPlan` entity, and `SubscriptionsModule` entity registration. Integration tests in `test/subscription-plans-database.integration.spec.ts` — **10/10 passed** on `mouna_test` (30 Nov 2026, recorded in `IMPLEMENTATION_PROGRESS.md`).

P2 database layer: migration `1796002000005-CreateSubscriptionsTables` creates `subscriptions`, `subscription_deliveries`, and `subscription_cancellation_requests` with the documented enums, foreign keys, CHECK constraints, and indexes. Matching entities are registered alongside `SubscriptionPlan` in `SubscriptionsModule`, which is imported by `AppModule`. PostgreSQL integration tests in `test/subscriptions-database.integration.spec.ts` — **15/15 passed** on `mouna_test` (30 Nov 2026), including isolated migration reversibility.

Customer subscription list, detail and cancellation-request routes, admin subscription and delivery routes, cancellation decisions, and refund recording are implemented. The mock payment webhook is integrated with transactional activation. Full sequential PostgreSQL/Redis E2E passed 77 tests with one opt-in auth throttling test skipped, and full sequential unit/integration tests passed 266. A real payment provider remains pending. The full Subscriptions feature is not **Verified**.

5 December 2026: Customer (and shared admin) subscription response Id fields for the subscription root, deliveries, and cancellation requests are serialized as Swagger `Id` strings, with nullable `reviewed_by` preserved as JSON null. See `IMPLEMENTATION_PROGRESS.md`.

5 December 2026: Admin cancellation-request list/approve/reject and admin subscription-delivery list/update response Id fields are serialized as Swagger `Id` strings, with nullable `reviewed_by` preserved as JSON null. See `IMPLEMENTATION_PROGRESS.md`.

Customer `POST /subscriptions` creates a pending subscription after checking the active plan, owned address and active zone, optional electronic payment method, and configured payment deadline. Prices are snapshotted from the plan and zone. A delayed BullMQ job and five-minute sweep invoke a row-locking expiry service that cancels only expired pending subscriptions without a successful payment. PostgreSQL/Redis HTTP tests cover these paths, including a real worker and a simulated concurrent payment transaction. An internal paid-activation service generates deliveries in the caller's transaction, with focused database tests passing. Integration with verified payment webhooks remains pending. The selected 30-minute setting is configured in `mouna_dev` and must be configured separately in other environments.

## 19. Known limitations

No automatic proration. No stock reservation. No gift.

Delivery reminders are implemented using a five-minute BullMQ sweep and a unique PostgreSQL index on the notification's delivery reference. PostgreSQL/Redis tests cover time boundaries, worker retries, recovery, and duplicate prevention. A missed reminder cannot be recovered after the delivery day begins in Asia/Damascus.

Feature E: the same-Grandma rule is validated when a plan is saved. Product edits reject a Grandma change while a plan references the box. The user confirmed that an unavailable Grandma and her active plans remain visible. The frontend should display «الجدة غير متوفرة مؤقتاً» on the Grandma and plan pages. It can obtain the Grandma's status from `GET /grandmas/{grandmaId}`; the plan response identifies her by ID. New orders are blocked while the Grandma is unavailable. Her unavailability alone does not block new subscriptions to an active plan. Existing orders and subscriptions continue. The order and subscription write routes and frontend behavior have not been implemented or verified here.

Plan image upload: an admin can upload an image using `POST /admin/uploads/images` and submit the returned URL as `image_url`. The route accepts either `products.create_edit` or `subscriptions.manage_plans`; plan writes still require `subscriptions.manage_plans`. The plan-only permission path passed HTTP tests.
