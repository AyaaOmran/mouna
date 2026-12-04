# ADR-016: Socket.IO order-status monitoring

**Status:** Accepted, 28 November 2026.

Socket.IO is approved for authenticated order-status updates and account notification updates. REST owns all business commands and resource data.

The `OrdersModule` owns one gateway on the `/orders` namespace. A client authenticates with the existing access token during the Socket.IO handshake and requests the documented order room. Customers may join only their own order; admin access follows the same scoped order-read authorization as HTTP. The gateway emits `order.status.updated` only after the transaction that writes `Order` and `OrderStatusHistory` commits. REST remains authoritative, so a client reconnects by fetching the current order and subscribing again.

The gateway uses PostgreSQL to receive committed history changes. Each instance routes events to its local rooms on the shared Socket.IO transport. For multiple instances with polling enabled, configure load-balancer sticky sessions. Socket CORS uses the existing application allowlist.

`NotificationsModule` implements `/notifications` with `socket.io` on the existing HTTP server. A PostgreSQL trigger signals notification inserts and read-state changes after commit, and each API process routes the signal to its connected recipient. The protocol is in [REALTIME.md](../../api/REALTIME.md).
