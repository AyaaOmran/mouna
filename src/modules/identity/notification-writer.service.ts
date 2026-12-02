import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Notification, NotificationStatus, NotificationType } from './entities/notification.entity.js';

const FULFILLMENT_NOTIFICATIONS = {
  preparing: 'بدأنا بتحضير طلبك.',
  ready: 'طلبك أصبح جاهزاً.',
  out_for_delivery: 'طلبك أصبح في الطريق إليك.',
  delivered: 'تم تسليم طلبك. نتمنى أن تنال منتجاتنا إعجابك.',
} as const;

export type FulfillmentNotificationStatus = keyof typeof FULFILLMENT_NOTIFICATIONS;

@Injectable()
export class NotificationWriter {
  async orderConfirmed(manager: EntityManager, customerId: number, orderId: number): Promise<void> {
    const repository = manager.getRepository(Notification);
    await repository.save(repository.create({
      user_id: customerId, order_id: orderId, subscription_id: null,
      type: NotificationType.ORDER_STATUS_CHANGED, status: NotificationStatus.UNREAD,
      message: 'تم تأكيد طلبك بعد نجاح الدفع',
    }));
  }

  async orderApproved(manager: EntityManager, customerId: number, orderId: number): Promise<void> {
    const repository = manager.getRepository(Notification);
    await repository.save(repository.create({
      user_id: customerId, order_id: orderId, subscription_id: null,
      type: NotificationType.ORDER_STATUS_CHANGED, status: NotificationStatus.UNREAD,
      message: 'تم تأكيد طلبك، وسيتم البدء بتجهيزه قريباً.',
    }));
  }

  async orderRejected(
    manager: EntityManager,
    customerId: number,
    orderId: number,
    reason: string,
  ): Promise<void> {
    const repository = manager.getRepository(Notification);
    await repository.save(repository.create({
      user_id: customerId, order_id: orderId, subscription_id: null,
      type: NotificationType.ORDER_REJECTED, status: NotificationStatus.UNREAD,
      message: `نعتذر، لم نتمكن من قبول طلبك. سبب الرفض: ${reason}`,
    }));
  }

  async orderCancelledByAdmin(
    manager: EntityManager,
    customerId: number,
    orderId: number,
    reason: string,
  ): Promise<void> {
    const repository = manager.getRepository(Notification);
    await repository.save(repository.create({
      user_id: customerId, order_id: orderId, subscription_id: null,
      type: NotificationType.ORDER_STATUS_CHANGED, status: NotificationStatus.UNREAD,
      message: `تم إلغاء طلبك من قبل الإدارة. سبب الإلغاء: ${reason}`,
    }));
  }

  async orderFulfillmentChanged(
    manager: EntityManager,
    customerId: number,
    orderId: number,
    status: FulfillmentNotificationStatus,
  ): Promise<void> {
    const repository = manager.getRepository(Notification);
    await repository.save(repository.create({
      user_id: customerId, order_id: orderId, subscription_id: null,
      type: NotificationType.ORDER_STATUS_CHANGED, status: NotificationStatus.UNREAD,
      message: FULFILLMENT_NOTIFICATIONS[status],
    }));
  }

  async subscriptionActivated(manager: EntityManager, customerId: number, subscriptionId: number): Promise<void> {
    const repository = manager.getRepository(Notification);
    await repository.save(repository.create({
      user_id: customerId, order_id: null, subscription_id: subscriptionId,
      type: NotificationType.SUBSCRIPTION_ACTIVATED, status: NotificationStatus.UNREAD,
      message: 'تم تفعيل اشتراكك بعد نجاح الدفع',
    }));
  }
}
