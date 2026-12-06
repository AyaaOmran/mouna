# Performance Optimizations (implemented only)

Every item below was verified against the code (see `VERIFICATION_REPORT.md`, section 9).
Design targets that are not implemented live in `docs/engineering/PERFORMANCE_AND_SCALABILITY.md`.

| Optimization | Where | Purpose |
|---|---|---|
| Redis-backed rate limiting | `project/src/common/throttler-redis.storage.ts`, `project/src/app.module.ts` | Shared counters across restarts |
| `AppThrottlerGuard` on auth routes | `project/src/common/throttler.guard.ts`, `auth.controller.ts` | 5 requests / 600 s with a 600 s block on login, register, OTP, password reset |
| Redis limits for the chatbot | `project/src/chatbot/chatbot-limits.service.ts` | Lua counters for flood / per-minute / per-day / global limits and socket leases (in-process fallback if Redis is down) |
| BullMQ on Redis | `project/src/app.module.ts`, subscriptions and reminders modules | Queues `payments` (`expire-sweep`, `expire-subscription`) and `notifications` (`reminder-sweep`, `delivery-reminder`) run outside the request |
| Pagination | catalog / orders DTOs and services | Default limit 20, max 100, deterministic `id` tie-breaker |
| Database indexes (`@Index`) | Category, Product, DeliveryZone, ShippingCity, Grandma, Subscription, User, OtpChallenge, Notification, RefreshToken, Address, ActivityLog, SubscriptionDelivery, OrderShippingDetail, Order, OrderStatusHistory, Review | Faster filtering and lookups |
| Pessimistic row locks | `products.service.ts` (stock), `addresses.service.ts` (address limit) | Correct concurrent stock reservation; no more than 5 active addresses under concurrency |
| Connection pool | `project/src/database/database.config.ts` (`DB_POOL_MAX`, default 10) | Tunable PostgreSQL pool |
| Helmet | `project/src/main.ts` | Secure HTTP headers |
| Post-commit realtime events | `orders.gateway.ts` | Order-status updates pushed over Socket.IO instead of client polling |

## Not implemented
Response compression and any HTTP/response caching (`CacheModule`). Catalog caching is deferred until a measurement misses the p95 target.
