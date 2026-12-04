# In-app notifications

## 1. Feature overview

Customers see account notifications and can mark one as read.

## 2. Scope

In: list, mark read, and refresh notifications in realtime while connected. Out: SMS and WhatsApp, except OTP which is not a notification row.

## 3. User roles

Customer for own rows. Creation is internal.

## 4. Permissions

Ownership. 404 for another user id.

## 5. Business rules

Types are the stable codes in BUSINESS_LOGIC. Message text is Arabic and is stored at insert time. Status is `unread` or `read`.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Order, payment, and subscription services insert a row in the same transaction as the state change. The reminder job inserts the upcoming-delivery row. A committed insert or read-state change signals the owning account's sockets to refetch.

## 7. Related entities

Notification, Order, Subscription.

## 8. Related endpoints

`GET /me/notifications`, `PATCH /me/notifications/{notificationId}`.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

The authenticated Socket.IO namespace and client refresh flow are defined in [REALTIME.md](../api/REALTIME.md).

## 9. Validation

Patch only accepts a transition to read.

## 10. Security requirements

No admin broadcast endpoint exists. Do not add one.

The server assigns rooms after access-token and active-account validation. Realtime events include no notification contents or account identifiers.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Index `(user_id, status, created_at DESC)`. Paginate with `page` and `limit`.

## 12. Background jobs

`delivery-reminder` and `reminder-sweep`. Other notifications are synchronous inserts.

## 13. Edge cases

A reminder for a delivery that is no longer scheduled does not insert a row.

Subscription delivery reminders use a nullable internal delivery reference. A partial unique index allows one upcoming reminder per delivery.

## 14. Failure scenarios

If the reminder job fails, the sweep retries scheduling. The state change that already committed is not rolled back.

## 15. Acceptance criteria

An order rejection creates `order_rejected`. Marking read is idempotent.

After a commit, the recipient's connected clients receive `notifications.changed` and refetch their own notifications. A rollback does not emit an event.

## 16. Testing requirements

Integration: status change and notification commit together. Job does not notify a cancelled delivery.

Realtime: authenticated handshake, recipient isolation, post-commit delivery, no event on rollback, and read-state invalidation through the HTTP route.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

Verified.

## 18. Progress

The notification HTTP routes and Socket.IO namespace are implemented. PostgreSQL migration `1796002000013` installs the commit-aware trigger. Apply the migration and connect the authenticated frontend using [REALTIME.md](../api/REALTIME.md).

The PostgreSQL, Socket.IO, and HTTP regression test passed on an isolated test database. The reminder and account suites passed with local Redis. See [IMPLEMENTATION_PROGRESS.md](../planning/IMPLEMENTATION_PROGRESS.md).

## 19. Known limitations

Arabic only. There is no locale preference and no fallback.
