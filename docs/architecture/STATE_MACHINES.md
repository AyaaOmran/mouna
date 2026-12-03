# State machines

Enums are lowercase in the API and database. Status values are technical names; the customer sees the Arabic label (`spec §11`). The approved set is in [ADR-020](https://www.google.com/search?q=ARCHITECTURE_DECISIONS.md%23adr-020-payment-with-order_id-and-the-simplified-order-status-set).

## Order status

```
pending
confirmed
preparing
ready
out_for_delivery
delivered
cancelled

```

Terminal states: `delivered`, `cancelled`.

There is no `awaiting_payment`, `shipped`, `in_transit`, or `rejected` status. Rejection is a `cancelled` order with a `cancel_reason` (`spec §10.2`).

### Regular cash

`pending` → `confirmed` → `preparing` → `ready` → `out_for_delivery` → `delivered`

`pending` → `cancelled` (rejection with reason, or customer cancellation)

`confirmed` → `cancelled` by an admin only (customers cannot cancel once `confirmed`; `can_cancel = false`)

An unpaid `pending` cash order moves to `confirmed` / `unpaid` when approved by an admin (`POST /admin/orders/{orderId}/approve`). If an admin marks a `pending` cash order as `paid` (`PATCH /admin/orders/{orderId}`), it automatically moves to `confirmed` / `paid` and writes an `OrderStatusHistory` row.

### Regular electronic

`pending` / `unpaid` → payment success sets `payment_status = paid` and automatically moves the order to `confirmed` (`confirmed` / `paid`, writing `OrderStatusHistory` with `changed_by = null`) → the same fulfillment path as cash

`pending` → `cancelled` (by customer or admin before payment)

`confirmed` → `cancelled` by an admin only (with reason and manual refund; customers cannot cancel once `confirmed`, `can_cancel = false`)

A failed attempt leaves the order `pending` / `unpaid`. The customer may start another transaction. There is no order payment deadline and no expiry.

A pending hosted payment with a stored URL can be resumed for the same method and amount. Resuming keeps the existing transaction and status.

### Event

`pending` / `unpaid` → payment success sets `payment_status = paid` and automatically moves the order to `confirmed` (`confirmed` / `paid`, writing `OrderStatusHistory` with `changed_by = null`) → `preparing` → `ready` → `out_for_delivery` → `delivered`

`pending` → `cancelled`

`confirmed` → `cancelled` by an admin only (with reason and manual refund; customers cannot cancel once `confirmed`, `can_cancel = false`)

An event order cannot move to `confirmed` while `unpaid` (`spec §10.2`, `§15`).

### Shipping

`pending` / `unpaid` → payment success sets `payment_status = paid` and automatically moves the order to `confirmed` (`confirmed` / `paid`, writing `OrderStatusHistory` with `changed_by = null`) → `preparing` → `ready` → `out_for_delivery` (handed to the carrier, company and tracking number entered) → `delivered`

`pending` → `cancelled`

`confirmed` → `cancelled` by an admin only (with reason and manual refund; customers cannot cancel once `confirmed`, `can_cancel = false`)

A shipping order cannot move to `confirmed` while `unpaid`. `out_for_delivery` is the only hand-over state (`spec §9.2`).

Admin fulfillment moves are one step forward on the path for that `order_type`. Skipping a step is a 409. Every accepted change writes `OrderStatusHistory`.

`is_scheduled` does not add a status. Staff move a scheduled order to `preparing` when preparation starts. The system does not move it by the clock in v1.

## Payment status

`unpaid` → `paid`

`paid` → `refunded`

There is no `failed` value on the order. A failed attempt is recorded on `PaymentTransaction`; the order stays `unpaid` and a retry creates a new transaction (`spec §10.3`; ADR-020).

A cash-on-delivery order may transition `unpaid` → `paid` only when an admin records cash collection through `PATCH /admin/orders/{orderId}` (ADR-013); if the order is still `pending`, this also moves it to `confirmed` and writes an `OrderStatusHistory` row.

Partial refunds are allowed. `payment_status` stays `paid` (or otherwise unchanged) after a partial refund. It becomes `refunded` only when cumulative recorded refunds equal the full eligible refundable amount. There is no `partially_refunded` value. A late succeeded electronic capture may be refunded while the order is still `unpaid`; a full refund of that captured amount sets `refunded` and does not reopen a cancelled order. Fulfillment status is not changed by recording a refund.

## Payment transaction

`pending` → `succeeded` | `failed`

No transition out of `succeeded` or `failed`. A retry creates a new row.

## Subscription

`pending_payment` → `active` | `cancelled`

`active` → `completed` | `cancelled`

Only subscriptions keep a payment deadline and the `expire-subscription` job.

## Subscription delivery

`scheduled` → `preparing` → `delivered`

`scheduled` → `cancelled`

`preparing` → `cancelled`

## Cancellation request

`pending` → `approved` | `rejected`

## Concurrency lock

The payment webhook and the subscription expiry handler take a row lock on the order or subscription inside one transaction, then re-read status. A cancelled row is not moved back to `confirmed` or `active`. A late payment success on a cancelled order leaves the order cancelled; staff record a manual refund.
