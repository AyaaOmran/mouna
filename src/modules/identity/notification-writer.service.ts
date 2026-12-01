import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Notification, NotificationStatus, NotificationType } from './entities/notification.entity.js';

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

  async subscriptionActivated(manager: EntityManager, customerId: number, subscriptionId: number): Promise<void> {
    const repository = manager.getRepository(Notification);
    await repository.save(repository.create({
      user_id: customerId, order_id: null, subscription_id: subscriptionId,
      type: NotificationType.SUBSCRIPTION_ACTIVATED, status: NotificationStatus.UNREAD,
      message: 'تم تفعيل اشتراكك بعد نجاح الدفع',
    }));
  }
}
