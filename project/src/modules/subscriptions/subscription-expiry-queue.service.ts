import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Job, Queue } from 'bullmq';
import { IsNull, Not, Repository } from 'typeorm';
import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionExpiryService } from './subscription-expiry.service.js';

const jobOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: { age: 86_400 },
  removeOnFail: false,
};

@Injectable()
export class SubscriptionExpiryQueue implements OnModuleInit {
  private readonly logger = new Logger(SubscriptionExpiryQueue.name);

  constructor(
    @InjectQueue('payments') private readonly queue: Queue,
    @InjectRepository(Subscription) private readonly subscriptions: Repository<Subscription>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler('expire-sweep', { every: 300_000 }, {
      name: 'expire-sweep',
      data: {},
      opts: jobOptions,
    });
  }

  async schedule(id: number, deadline: Date): Promise<void> {
    await this.queue.add('expire-subscription', { subscriptionId: id }, {
      ...jobOptions,
      jobId: `expire-subscription-${id}`,
      delay: Math.max(0, deadline.getTime() - Date.now()),
    });
  }

  async sweep(): Promise<void> {
    const pending = await this.subscriptions.find({
      select: { id: true, payment_deadline: true },
      where: { status: 'pending_payment', payment_deadline: Not(IsNull()) },
    });
    for (const subscription of pending) {
      if (subscription.payment_deadline) {
        await this.schedule(subscription.id, subscription.payment_deadline);
      }
    }
    this.logger.log(`Reviewed ${pending.length} pending subscription deadlines`);
  }
}

@Processor('payments')
export class SubscriptionExpiryProcessor extends WorkerHost {
  private readonly logger = new Logger(SubscriptionExpiryProcessor.name);

  constructor(
    private readonly expiry: SubscriptionExpiryService,
    private readonly deadlines: SubscriptionExpiryQueue,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name === 'expire-sweep') {
      await this.deadlines.sweep();
    } else if (job.name === 'expire-subscription') {
      await this.expiry.expire(Number((job.data as { subscriptionId: number }).subscriptionId));
    }
  }

  @OnWorkerEvent('completed')
  completed(job: Job): void {
    this.logger.log(`Completed ${job.name} (${job.id})`);
  }

  @OnWorkerEvent('failed')
  failed(job: Job | undefined, error: Error): void {
    this.logger.error(`Failed ${job?.name ?? 'unknown'} (${job?.id ?? 'unknown'}): ${error.message}`);
  }
}
