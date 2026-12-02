# Reviews

## Feature and business rules

A customer may review any subset of products in an owned delivered order: one or more unreviewed order items per submission, with an independent integer rating 1–5 and optional comment (maximum 2000 characters) for each. Reviewing every product is not required. Other unreviewed items may be submitted later within the same window. Each order item can be reviewed once; duplicate items in one batch or previously reviewed items return 409 REVIEW_ALREADY_EXISTS. Batches are atomic. The server derives product_id from the order item and verifies ownership and membership in the specified order.

The review window is 7 × 24 hours from the first transition to delivered, using its OrderStatusHistory timestamp. Submission is allowed while server time is strictly before that timestamp plus 7 days; at or after the deadline it returns 409 REVIEW_WINDOW_EXPIRED. Before delivery it returns 409 ORDER_NOT_DELIVERED. A foreign/missing order or item returns 404. Deadline and eligibility are computed, not stored.

Reviews publish immediately without moderation. No edit/delete or public comment-list endpoint is provided. Subscription deliveries are not reviewable. Product rating_avg is computed from reviews submitted for that product only. Grandma ratings are removed from all responses and UI.

## HTTP contract and customer flow

From My Orders, the customer opens a delivered order and selects Review products. GET /orders/{orderId} returns each item's nullable review and can_review, plus the order's review_deadline. Display the button while at least one item can_review. The rating screen allows selecting one or more eligible products, assigning separate stars and optional comments, then submitting POST /orders/{orderId}/reviews with a reviews array of order_item_id, rating, and optional comment. Refetch order detail after success. Server eligibility remains authoritative.

Swagger 3.3.2 documents 403 FORBIDDEN for authenticated non-customers and 500 INTERNAL_SERVER_ERROR for an owned delivered order missing delivery history. In the latter state, order detail preserves any existing reviews, sets review_deadline to null, and sets can_review to false.

## Data and dependencies

Reviews depends on Orders and OrderItem. Review has a unique order_item_id FK, product_id FK derived from that item, rating, comment, and audit timestamps. See DATABASE_DESIGN.md and ADR-029. No new admin permission is introduced; ownership authorizes the customer route.

## Security and performance

Enforce ownership, item/order membership, deadline, duplicate protection, and atomic submission in the service. Use parameterized queries and a unique order_item_id constraint for concurrent submissions. Index product_id for rating aggregates. Never infer grandma ratings from these rows.

## Acceptance and required tests

Cover subset submission, later submission of remaining items, duplicate/concurrent submissions, batch rollback, 1–5 bounds, optional comments and length, ownership, item membership, before delivery, exact deadline and boundary before it, product-only aggregates, and absence of grandma rating fields. No job is required to expire reviews; compute eligibility on reads and writes.

## Implementation status

In Progress — tests pending (testing agent). Forward migration `1796002000010` and the entity provide item-level storage. Reviews has a transactional submission service, a guarded controller, and a batched review lookup for Orders. Luna passed the available unit, validation, PostgreSQL and public catalog checks. G8 tracks Developer 3's transaction-aware eligibility read, production delivery-history writer, and order-detail projection. The controller awaits that integration before registration and full HTTP verification. Results are in [IMPLEMENTATION_PROGRESS.md](../planning/IMPLEMENTATION_PROGRESS.md).
