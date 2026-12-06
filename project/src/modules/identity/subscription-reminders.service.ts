import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { DataSource } from 'typeorm';

const options = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: { age: 86_400 },
  removeOnFail: false,
};

const eligible = (timestamp: string) => `
  s.status = 'active' AND d.status = 'scheduled'
  AND (d.delivery_date - 1 + time '09:00') <= ${timestamp}::timestamptz AT TIME ZONE 'Asia/Damascus'
  AND d.delivery_date > (${timestamp}::timestamptz AT TIME ZONE 'Asia/Damascus')::date
`;

@Injectable()
export class SubscriptionRemindersService implements OnModuleInit {
  constructor(
    @InjectQueue('notifications') private readonly queue: Queue,
    private readonly dataSource: DataSource,
  ) {}

  currentTime(): Date { return new Date(); }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler('reminder-sweep', { every: 300_000 }, {
      name: 'reminder-sweep', data: {}, opts: options,
    });
  }

  async sweep(): Promise<void> {
    const rows = await this.dataSource.query<{ id: number }[]>(`
      SELECT d.id FROM subscription_deliveries d
      JOIN subscriptions s ON s.id = d.subscription_id
      WHERE ${eligible('$1')} AND NOT EXISTS (
        SELECT 1 FROM notifications n WHERE n.subscription_delivery_id = d.id
        AND n.type = 'subscription_delivery_upcoming'
      )
    `, [this.currentTime()]);
    await this.queue.addBulk(rows.map(({ id }) => ({
      name: 'delivery-reminder', data: { deliveryId: id },
      opts: { ...options, jobId: `remind-delivery-${id}` },
    })));
    for (const { id } of rows) {
      const job = await this.queue.getJob(`remind-delivery-${id}`);
      const state = await job?.getState();
      if (job && (state === 'failed' || state === 'completed')) {
        try {
          await job.retry(state, { resetAttemptsMade: true, resetAttemptsStarted: true });
        } catch (error) {
          // Another sweep may already have retried this job.
          if (await job.getState() === state) throw error;
        }
      }
    }
  }

  async remind(deliveryId: number): Promise<void> {
    await this.dataSource.query(`
      INSERT INTO notifications (user_id, subscription_id, subscription_delivery_id, type, message)
      SELECT s.customer_id, s.id, d.id, 'subscription_delivery_upcoming',
        'تذكير بتوصيلة اشتراكك بتاريخ ' || to_char(d.delivery_date, 'YYYY-MM-DD')
      FROM subscription_deliveries d JOIN subscriptions s ON s.id = d.subscription_id
      WHERE d.id = $1 AND ${eligible('$2')}
      FOR SHARE OF s, d
      ON CONFLICT (subscription_delivery_id)
        WHERE subscription_delivery_id IS NOT NULL AND type = 'subscription_delivery_upcoming'
      DO NOTHING
    `, [deliveryId, this.currentTime()]);
  }
}

@Processor('notifications')
export class SubscriptionRemindersProcessor extends WorkerHost {
  constructor(private readonly reminders: SubscriptionRemindersService) { super(); }

  async process(job: Job<{ deliveryId: number }>): Promise<void> {
    if (job.name === 'reminder-sweep') await this.reminders.sweep();
    if (job.name === 'delivery-reminder') await this.reminders.remind(job.data.deliveryId);
  }
}
