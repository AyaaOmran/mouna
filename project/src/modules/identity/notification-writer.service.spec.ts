import { describe, expect, it } from 'vitest';
import type { EntityManager } from 'typeorm';
import {
  NotificationStatus,
  NotificationType,
} from './entities/notification.entity.js';
import { NotificationWriter } from './notification-writer.service.js';

describe('NotificationWriter fulfillment messages', () => {
  it.each([
    ['preparing', 'بدأنا بتحضير طلبك.'],
    ['ready', 'طلبك أصبح جاهزاً.'],
    ['out_for_delivery', 'طلبك أصبح في الطريق إليك.'],
    ['delivered', 'تم تسليم طلبك. نتمنى أن تنال منتجاتنا إعجابك.'],
  ] as const)('stores one %s notification without the admin note', async (status, message) => {
    const saved: object[] = [];
    const manager = {
      getRepository: () => ({
        create: (value: object) => value,
        save: async (value: object) => {
          saved.push(value);
          return value;
        },
      }),
    } as unknown as EntityManager;

    await new NotificationWriter().orderFulfillmentChanged(
      manager,
      11,
      42,
      status,
    );

    expect(saved).toEqual([
      {
        user_id: 11,
        order_id: 42,
        subscription_id: null,
        type: NotificationType.ORDER_STATUS_CHANGED,
        status: NotificationStatus.UNREAD,
        message,
      },
    ]);
  });

  it('stores an admin cancellation as order_status_changed with the reason', async () => {
    const saved: object[] = [];
    const manager = {
      getRepository: () => ({
        create: (value: object) => value,
        save: async (value: object) => {
          saved.push(value);
          return value;
        },
      }),
    } as unknown as EntityManager;

    await new NotificationWriter().orderCancelledByAdmin(
      manager,
      11,
      42,
      'نفاد الكمية',
    );

    expect(saved).toEqual([
      {
        user_id: 11,
        order_id: 42,
        subscription_id: null,
        type: NotificationType.ORDER_STATUS_CHANGED,
        status: NotificationStatus.UNREAD,
        message: 'تم إلغاء طلبك من قبل الإدارة. سبب الإلغاء: نفاد الكمية',
      },
    ]);
  });
});
