# Realtime API

REST is the source of truth for account and order data. The notification and order-status protocols are documented here. See the [chatbot socket contract](../chatbot-socket-contract.md) for `/chat`. REST operations and response schemas are defined in [swagger.yaml](swagger.yaml).

## Frontend setup

Install the frontend dependency with `npm install socket.io-client`. Set `apiOrigin` to the backend origin, such as `http://localhost:3000`. Keep the transport path at `/socket.io` and use `/notifications` or `/orders` as the namespace. Keep using the existing REST client with its `/api/v1` base for data requests.

In the examples, `getCurrentAccessToken()` reads the latest access JWT from the frontend session. On `connect_error` with `data.code === 'UNAUTHORIZED'`, use the existing auth flow to refresh the token before retrying. On `disconnect` with reason `io server disconnect`, reconnect explicitly if still signed in, refreshing the token first if needed. Socket.IO handles network reconnections.

## Account notifications

- Connect to the API origin and namespace `/notifications`. The Socket.IO transport path is `/socket.io`, outside the `/api/v1` prefix.
- Pass the current access JWT as `auth: { token: accessToken }`. The server verifies the token and checks that the account is active. It assigns the room from the authenticated account ID. The client sends no room ID or subscription event.
- Listen for `notifications.changed`. This event has no arguments. The server emits it after a notification insert or read-state update commits, including writes from background jobs. Several changes can produce one event.
- On `connect` and `notifications.changed`, refetch the notification list and unread count. Use `meta.total` from `GET /api/v1/me/notifications?status=unread&page=1&limit=1` for the badge. Mount the socket in the authenticated app shell so it works across pages.
- The server disconnects the session when its access token expires. On a server-initiated disconnect, reconnect explicitly with a current token. Use the existing token refresh flow if it expired. Update the handshake token whenever the access token rotates. If the server rejects authentication, `connect_error` includes `data.code: UNAUTHORIZED`.
- Disconnect and remove listeners when the user signs out or the authenticated app shell unmounts. Refetching after reconnect recovers changes made while offline. Delivery is best-effort, with no replay; the server also asks clients to refetch when its database listener recovers.

```ts
import { io } from 'socket.io-client';

const socket = io(`${apiOrigin}/notifications`, {
  autoConnect: false,
  auth: (callback) => callback({ token: getCurrentAccessToken() }),
});

socket.on('connect', refreshNotifications);
socket.on('notifications.changed', refreshNotifications);
socket.connect();

// Call on logout or when leaving the authenticated app shell.
const disposeNotifications = () => {
  socket.off('connect', refreshNotifications);
  socket.off('notifications.changed', refreshNotifications);
  socket.disconnect();
};
```

### Notification deployment

Apply migration `1796002000013-PublishNotificationChanges` before enabling the frontend connection. Each API process uses one persistent PostgreSQL `LISTEN` session. That connection requires a direct database connection or a session-mode pooler.

Forward `/socket.io` polling and WebSocket upgrades to the API. Add the frontend's origin to `CORS_ORIGIN`. PostgreSQL broadcasts the committed change to each API instance, and each instance delivers it to its own connected rooms. When running multiple API instances with polling enabled, configure sticky sessions on the load balancer.

## Order-status monitoring

### Connection and authorization

- Connect to the API origin and namespace `/orders`, using transport path `/socket.io` and `auth: { token: accessToken }`.
- Send `order.subscribe` with `{ "order_id": "<integer id>" }`. A successful acknowledgment is `{ "ok": true }`. A failure includes `ok: false`, an error `code`, and an Arabic `message`.
- Customers can subscribe to their own orders. Admins need `orders.view`. Super admins inherit this permission. Missing orders and denied subscriptions both acknowledge with `NOT_FOUND`. Before delivering an update, the server rechecks active-account status, ownership, and read permission and removes subscriptions that have lost access.
- Disconnect the order socket when leaving the order view or signing out. At token rotation, reconnect with the new token.

### Server event

After an order status change and its `OrderStatusHistory` row commit, the server emits `order.status.updated` to that order's room:

```json
{
  "order_id": "123",
  "status": "confirmed",
  "payment_status": "paid",
  "changed_at": "2026-11-28T12:00:00.000Z"
}
```

The payload has only the four fields shown above. It describes an order status transition. Payment-only changes are available through REST. On every connection, subscribe and refresh the order through REST after the acknowledgment so changes during reconnect are recovered. On `order.status.updated`, refresh the detail and timeline using `GET /api/v1/orders/{orderId}` for customers or `GET /api/v1/admin/orders/{orderId}` for admins. On a server-initiated disconnect, reconnect explicitly using the current access token and refresh it if expired.

### Frontend example

Mount this when the order view opens. `refreshOrder()` uses the existing detail request for the current user role. `showOrderSocketError()` reports a subscription failure in the view while REST remains available.

```ts
import { io } from 'socket.io-client';

type OrderSubscription =
  | { ok: true }
  | { ok: false; code: string; message: string };

const orderSocket = io(`${apiOrigin}/orders`, {
  autoConnect: false,
  auth: (callback) => callback({ token: getCurrentAccessToken() }),
});

const subscribe = () => {
  orderSocket.timeout(5000).emit(
    'order.subscribe',
    { order_id: String(orderId) },
    (error: Error | null, reply?: OrderSubscription) => {
      if (!orderSocket.connected) return;
      if (reply?.ok === false) {
        showOrderSocketError(reply.message);
      } else if (error || !reply) {
        showOrderSocketError('تعذّر متابعة حالة الطلب');
      }
      refreshOrder();
    },
  );
};

const onStatusUpdated = (event: { order_id: string }) => {
  if (event.order_id === String(orderId)) refreshOrder();
};

orderSocket.on('connect', subscribe);
orderSocket.on('order.status.updated', onStatusUpdated);
orderSocket.connect();

// Call on logout, when leaving the view, or before switching to another order.
const disposeOrderSocket = () => {
  orderSocket.off('connect', subscribe);
  orderSocket.off('order.status.updated', onStatusUpdated);
  orderSocket.disconnect();
};
```

### Operations

Apply migration `1796002000014-PublishOrderStatusChanges` before enabling the frontend. Orders and notifications share one Socket.IO transport and the `CORS_ORIGIN` allowlist. Each API instance receives committed order events over its PostgreSQL listener and routes them to its connected order rooms. With multiple API instances and polling enabled, configure sticky sessions at the load balancer.
