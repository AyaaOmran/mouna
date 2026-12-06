import { NotFoundException } from '@nestjs/common';
import type { EntityManager, Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import {
  Notification,
  NotificationStatus,
  NotificationType,
} from '../identity/entities/notification.entity.js';
import { NotificationsService } from './notifications.service.js';

const makeNotification = (overrides: Partial<Notification> = {}): Notification => ({
  id: 7,
  user_id: 11,
  type: NotificationType.ORDER_REJECTED,
  message: 'تم رفض طلبك',
  status: NotificationStatus.UNREAD,
  order_id: 42,
  subscription_id: null,
  created_at: new Date('2026-12-01T07:00:00Z'),
  ...overrides,
});

describe('NotificationsService', () => {
  it('filters and orders notifications newest first', async () => {
    const repo = {
      findAndCount: vi.fn().mockResolvedValue([[makeNotification()], 1]),
    } as unknown as Repository<Notification>;
    const service = new NotificationsService(repo);

    const result = await service.list(11, {
      page: 2,
      limit: 10,
      status: NotificationStatus.UNREAD,
    });

    expect(repo.findAndCount).toHaveBeenCalledWith({
      where: { user_id: 11, status: NotificationStatus.UNREAD },
      order: { created_at: 'DESC', id: 'DESC' },
      skip: 10,
      take: 10,
    });
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 1, total_pages: 1 });
  });

  it('returns an empty data array when page is beyond the last page', async () => {
    const repo = {
      findAndCount: vi.fn().mockResolvedValue([[makeNotification()], 1]),
    } as unknown as Repository<Notification>;
    const service = new NotificationsService(repo);

    const result = await service.list(11, { page: 3, limit: 20 });

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({ page: 3, limit: 20, total: 1, total_pages: 1 });
  });

  it('marks unread notification read and leaves an already-read row unchanged', async () => {
    const unread = makeNotification();
    const read = makeNotification({ status: NotificationStatus.READ });
    const save = vi.fn().mockImplementation(async (value: Notification) => value);
    const repo = {
      findOne: vi.fn()
        .mockResolvedValueOnce(unread)
        .mockResolvedValueOnce(read),
      save,
    } as unknown as Repository<Notification>;
    const service = new NotificationsService(repo);

    await expect(service.markRead(11, 7)).resolves.toMatchObject({ status: NotificationStatus.READ });
    await expect(service.markRead(11, 7)).resolves.toMatchObject({ status: NotificationStatus.READ });

    expect(save).toHaveBeenCalledTimes(1);
  });

  it('returns 404 for another user notification', async () => {
    const repo = {
      findOne: vi.fn().mockResolvedValue(null),
    } as unknown as Repository<Notification>;
    const service = new NotificationsService(repo);

    await expect(service.markRead(11, 7)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('creates through the given transaction manager', async () => {
    const created = makeNotification();
    const create = vi.fn().mockReturnValue(created);
    const save = vi.fn().mockResolvedValue(created);
    const getRepository = vi.fn().mockReturnValue({ create, save });
    const manager = { getRepository } as unknown as EntityManager;
    const service = new NotificationsService({} as Repository<Notification>);

    await service.create(manager, {
      userId: 11,
      type: NotificationType.SUBSCRIPTION_ACTIVATED,
      message: 'تم تفعيل اشتراكك',
      orderId: null,
      subscriptionId: 12,
    });

    expect(getRepository).toHaveBeenCalledWith(Notification);
    expect(create).toHaveBeenCalledWith({
      user_id: 11,
      type: NotificationType.SUBSCRIPTION_ACTIVATED,
      message: 'تم تفعيل اشتراكك',
      order_id: null,
      subscription_id: 12,
    });
    expect(save).toHaveBeenCalledWith(created);
  });
});
