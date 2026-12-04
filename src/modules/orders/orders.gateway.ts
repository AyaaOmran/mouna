import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Namespace } from 'socket.io';
import type { Repository } from 'typeorm';
import { AuthService, type RealtimeSession } from '../identity/auth/auth.service.js';
import { PostgresRealtimeListener } from '../realtime/postgres-realtime.listener.js';
import { RealtimeServer } from '../realtime/realtime.server.js';
import { ORDER_PAYMENT_STATUSES, ORDER_STATUSES } from './entities/order-enums.js';
import { Order } from './entities/order.entity.js';

type SubscriptionResult =
  | { ok: true }
  | { ok: false; code: 'VALIDATION_ERROR' | 'NOT_FOUND' | 'INTERNAL_ERROR'; message: string };

type OrderStatusEvent = Pick<Order, 'status' | 'payment_status'> & {
  order_id: string;
  changed_at: string;
};

type OrderCommands = {
  'order.subscribe': (input: unknown, acknowledge?: (result: SubscriptionResult) => void) => void;
};

type OrderEvents = { 'order.status.updated': (event: OrderStatusEvent) => void };
type OrderNamespace = Namespace<OrderCommands, OrderEvents, Record<never, never>, RealtimeSession>;

function parseOrderId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= 2147483647 ? id : null;
}

@Injectable()
export class OrdersGateway implements OnApplicationBootstrap {
  private readonly logger = new Logger(OrdersGateway.name);
  private readonly deliveries = new Map<number, Promise<void>>();

  constructor(
    private readonly realtime: RealtimeServer,
    private readonly changes: PostgresRealtimeListener,
    private readonly auth: AuthService,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const namespace = this.realtime.namespace<OrderCommands, OrderEvents>('/orders');
    if (!namespace) return;

    namespace.on('connection', (socket) => {
      socket.on('order.subscribe', async (input, acknowledge) => {
        const reply = typeof acknowledge === 'function' ? acknowledge : undefined;
        const orderId = input && typeof input === 'object' && 'order_id' in input
          ? parseOrderId(input.order_id)
          : null;
        if (orderId === null) {
          reply?.({ ok: false, code: 'VALIDATION_ERROR', message: 'معرّف الطلب غير صالح' });
          return;
        }
        try {
          const readers = await this.findReaders(orderId, [socket.data.userId]);
          if (!readers.has(socket.data.userId)) {
            reply?.({ ok: false, code: 'NOT_FOUND', message: 'الطلب غير موجود' });
            return;
          }
          if (!socket.connected) return;
          await socket.join(this.room(orderId));
          reply?.({ ok: true });
        } catch {
          this.logger.warn('Order socket subscription failed');
          reply?.({ ok: false, code: 'INTERNAL_ERROR', message: 'تعذّر متابعة حالة الطلب' });
        }
      });
    });

    await this.changes.start(
      'monat_order_status_changed',
      (payload) => this.enqueueDelivery(namespace, payload),
      // Clients reconnect and restore REST state if the listener missed updates.
      () => namespace.disconnectSockets(),
    );
  }

  private enqueueDelivery(namespace: OrderNamespace, payload: string): void {
    const event = this.parseStatusEvent(payload);
    if (!event) return;

    const orderId = Number(event.order_id);
    const delivery = (this.deliveries.get(orderId) ?? Promise.resolve())
      .then(() => this.deliver(namespace, orderId, event))
      .catch(() => {
        this.logger.warn('Order socket delivery failed');
        // A reconnect restores current state through REST.
        namespace.local.in(this.room(orderId)).disconnectSockets();
      })
      .finally(() => {
        if (this.deliveries.get(orderId) === delivery) this.deliveries.delete(orderId);
      });
    this.deliveries.set(orderId, delivery);
  }

  private async deliver(namespace: OrderNamespace, orderId: number, event: OrderStatusEvent): Promise<void> {
    const room = this.room(orderId);
    const sockets = await namespace.local.in(room).fetchSockets();
    if (!sockets.length) return;

    const userIds = [...new Set(sockets.map((socket) => socket.data.userId))];
    const readers = await this.findReaders(orderId, userIds);
    for (const socket of sockets) {
      if (readers.has(socket.data.userId) && socket.data.expiresAt > Date.now()) {
        socket.emit('order.status.updated', event);
      } else {
        socket.leave(room);
      }
    }
  }

  private async findReaders(orderId: number, userIds: number[]): Promise<Set<number>> {
    const order = await this.orders.findOne({ where: { id: orderId }, select: { customer_id: true } });
    return order
      ? this.auth.findActiveResourceReaders(userIds, order.customer_id, 'orders.view')
      : new Set();
  }

  private parseStatusEvent(payload: string): OrderStatusEvent | null {
    let raw: Partial<OrderStatusEvent> | null;
    try {
      raw = JSON.parse(payload) as Partial<OrderStatusEvent> | null;
    } catch {
      return null;
    }
    if (!raw || typeof raw.order_id !== 'string' || parseOrderId(raw.order_id) === null ||
        !raw.status || !ORDER_STATUSES.includes(raw.status) ||
        !raw.payment_status || !ORDER_PAYMENT_STATUSES.includes(raw.payment_status) ||
        typeof raw.changed_at !== 'string' || !Number.isFinite(Date.parse(raw.changed_at))) {
      return null;
    }
    return {
      order_id: raw.order_id,
      status: raw.status,
      payment_status: raw.payment_status,
      changed_at: new Date(raw.changed_at).toISOString(),
    };
  }

  private room(orderId: number): string {
    return `order:${orderId}`;
  }
}
