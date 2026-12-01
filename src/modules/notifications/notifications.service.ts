import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { EntityManager, Repository } from 'typeorm';
import {
  Notification,
  NotificationStatus,
  NotificationType,
} from '../identity/entities/notification.entity.js';
import type { ListNotificationsQuery } from './dto/list-notifications.query.js';

export interface CreateNotificationInput {
  userId: number;
  type: NotificationType;
  message: string; // Arabic, stored at insert time (ADR-017)
  orderId?: number | null;
  subscriptionId?: number | null;
}

const toDto = (n: Notification) => ({
  id: String(n.id),
  type: n.type,
  message: n.message,
  status: n.status,
  order_id: n.order_id === null ? null : String(n.order_id),
  subscription_id:
    n.subscription_id === null ? null : String(n.subscription_id),
  created_at: n.created_at,
});

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly repo: Repository<Notification>,
  ) {}

  /** Internal use by Orders/Subscriptions. Pass the caller's manager so the insert commits with the status change. */
  async create(
    manager: EntityManager,
    input: CreateNotificationInput,
  ): Promise<void> {
    const repo = manager.getRepository(Notification);
    await repo.save(
      repo.create({
        user_id: input.userId,
        type: input.type,
        message: input.message,
        order_id: input.orderId ?? null,
        subscription_id: input.subscriptionId ?? null,
      }),
    );
  }

  async list(userId: number, q: ListNotificationsQuery) {
    const [rows, total] = await this.repo.findAndCount({
      where: { user_id: userId, ...(q.status ? { status: q.status } : {}) },
      order: { created_at: 'DESC', id: 'DESC' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    });
    const totalPages = Math.ceil(total / q.limit);
    return {
      data: q.page > totalPages ? [] : rows.map(toDto),
      meta: {
        page: q.page,
        limit: q.limit,
        total,
        total_pages: totalPages,
      },
    };
  }

  /** Idempotent. Another user's id returns 404. */
  async markRead(userId: number, id: number) {
    const n = await this.repo.findOne({ where: { id, user_id: userId } });
    if (!n)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'المورد غير موجود',
      });
    if (n.status !== NotificationStatus.READ) {
      n.status = NotificationStatus.READ;
      await this.repo.save(n);
    }
    return toDto(n);
  }
}
