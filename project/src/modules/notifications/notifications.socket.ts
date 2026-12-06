import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { PostgresRealtimeListener } from '../realtime/postgres-realtime.listener.js';
import { RealtimeServer } from '../realtime/realtime.server.js';

type NotificationEvents = { 'notifications.changed': () => void };

@Injectable()
export class NotificationsSocket implements OnApplicationBootstrap {
  constructor(
    private readonly realtime: RealtimeServer,
    private readonly changes: PostgresRealtimeListener,
  ) {}

  onApplicationBootstrap(): void {
    const notifications = this.realtime.namespace<Record<never, never>, NotificationEvents>('/notifications');
    if (!notifications) return;

    notifications.on('connection', (socket) => {
      void socket.join(this.room(socket.data.userId));
    });

    void this.changes.start(
      'monat_notifications_changed',
      (payload) => {
        const userId = Number(payload);
        if (Number.isInteger(userId) && userId > 0) {
          notifications.to(this.room(userId)).emit('notifications.changed');
        }
      },
      () => notifications.emit('notifications.changed'),
    );
  }

  private room(userId: number): string {
    return `user:${userId}`;
  }
}
