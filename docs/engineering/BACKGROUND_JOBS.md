# Background jobs

Redis and BullMQ are required. `@nestjs/bullmq` is the integration. Two queues are currently active.

| Queue | Jobs | Owner | Status |
|---|---|---|---|
| `otp` | `send-otp` | Identity | **DEFERRED** — OTP SMS is sent synchronously through the UltraMsg-to-mock fallback, and the API currently exposes `delivery_mode` (`whatsapp` or `mock`) for the frontend. An asynchronous queue cannot determine that mode at response time without changing the contract. |
| `payments` | `expire-subscription`, repeatable `expire-sweep` | Subscriptions | Active |
| `notifications` | `delivery-reminder`, repeatable `reminder-sweep` | Notifications | Active |

Orders have no expiry job (ADR-020).

## Policy

- Attempts: 5.
- Backoff: exponential, 30 seconds.
- Remove completed jobs after 24 hours. Keep failed jobs for inspection.
- `jobId` is deterministic for active jobs: `expire-subscription-<subscriptionId>`, `remind-delivery:<deliveryId>`. The subscription expiry ID uses a hyphen because the installed BullMQ version rejects colons in custom job IDs. The deferred OTP job ID would be `otp:<challengeId>`, but is not currently created.
- A repeatable sweep runs every 5 minutes and enqueues missing delayed jobs. The sweep itself uses a fixed job id so two workers do not double-schedule it. BullMQ job ids stop duplicate execution of the same id while it exists.

## What stays in the request transaction

- Stock reservation and release.
- Order, payment, and subscription status changes.
- Creation of subscription delivery rows.
- Insert of in-app notifications, except the 24-hour reminder, which is queued because it waits.
- Webhook application after signature verification.

Queue-after-commit: write the database row, commit, then enqueue. If enqueue fails, the sweep repairs subscription expiry and reminders. OTP delivery remains a synchronous request-time SMS operation; provider failure is isolated from the OTP HTTP contract and leaves the challenge in place. The client can request a new code only through the existing register or forgot-password endpoint. Do not add a resend endpoint that the API list does not contain.

## Expiry

Only subscriptions expire. The delayed job runs at the subscription `payment_deadline`. It locks the row. It cancels only `pending_payment` subscriptions that are still unpaid. Orders have no deadline and no expiry job (ADR-020).

## Reminder

The five-minute sweep queues reminders due from 09:00 on the day before delivery in Asia/Damascus. It can recover missed runs until the delivery day begins and retries retained failed or completed jobs when no notification exists. The worker checks that the subscription is active and the delivery is scheduled. The notification type is `subscription_delivery_upcoming`, and the job ID is `remind-delivery-<deliveryId>`.

## Failure and recovery

Failed jobs stay in the BullMQ failed set. There is no product endpoint to retry them. Recovery is an operational action against Redis, documented for whoever runs the process. A vendor dashboard such as Bull Board is not added in v1.

Workers must be idempotent. Expiry checks status before writing. No OTP worker exists while the OTP queue is deferred.
## Monitoring

Log job name, id, and failure reason. Do not log OTP values or gateway secrets. A healthy worker logs completed and failed counts. No metrics vendor is selected. See [LOGGING_AND_MONITORING.md](LOGGING_AND_MONITORING.md).
