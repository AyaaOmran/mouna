import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Job, Queue } from 'bullmq';
import { DataSource, In } from 'typeorm';
import { getE2eDescribe } from './helpers/e2e-environment.js';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV ??= 'test';
  process.env.JWT_ACCESS_SECRET ??= '0123456789abcdef0123456789abcdef';
  process.env.REDIS_URL ??= 'redis://127.0.0.1:6379';
  process.env.SMS_PROVIDER ??= 'console';
  process.env.PUBLIC_WEB_ORIGIN ??= 'https://monat.example.test';
  process.env.PAYMENT_PROVIDER ??= 'unconfigured';
});

import { AppModule } from '../project/src/app.module.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { Box } from '../project/src/modules/catalog/entities/box.entity.js';
import { Product } from '../project/src/modules/catalog/entities/product.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Notification, NotificationType } from '../project/src/modules/identity/entities/notification.entity.js';
import { User, UserRole } from '../project/src/modules/identity/entities/user.entity.js';
import { Subscription } from '../project/src/modules/subscriptions/entities/subscription.entity.js';
import { SubscriptionDelivery } from '../project/src/modules/subscriptions/entities/subscription-delivery.entity.js';
import { SubscriptionPlan } from '../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { SubscriptionRemindersService } from '../project/src/modules/identity/subscription-reminders.service.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME);
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Subscription reminder E2E requires a configured _test database');
}
const describeDatabase = await getE2eDescribe(configured, {
  requiresRedis: true,
  suiteName: 'Subscription reminder E2E',
});

function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

async function damascusInstant(db: DataSource, date: string, time: string): Promise<Date> {
  const rows = await db.query<Array<{ instant: Date }>>(
    `SELECT (($1::date + $2::time) AT TIME ZONE 'Asia/Damascus') AS instant`, [date, time],
  );
  return rows[0]!.instant;
}

async function waitForNotification(db: DataSource, deliveryId: number, timeoutMs = 8_000): Promise<Notification | null> {
  const deadline = Date.now() + timeoutMs;
  do {
    const row = await db.getRepository(Notification).findOneBy({
      subscription_delivery_id: deliveryId,
      type: NotificationType.SUBSCRIPTION_DELIVERY_UPCOMING,
    });
    if (row) return row;
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  return null;
}

async function waitForJobState(queue: Queue, jobId: string, expected: string, timeoutMs = 5_000): Promise<string | undefined> {
  const deadline = Date.now() + timeoutMs;
  let state: string | undefined;
  do {
    state = await (await queue.getJob(jobId))?.getState();
    if (state === expected) return state;
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  return state;
}

describeDatabase('Subscription delivery reminders with PostgreSQL and BullMQ', () => {
  let app: INestApplication;
  let db: DataSource;
  let queue: Queue;
  let reminders: SubscriptionRemindersService;
  let customerA: User;
  let customerB: User;
  let grandma: Grandma;
  let category: Category;
  let product: Product;
  let box: Box;
  let plan: SubscriptionPlan;
  let zone: DeliveryZone;
  let addressA: Address;
  let addressB: Address;
  const suffix = randomUUID().replaceAll('-', '');
  const subscriptions: Subscription[] = [];
  const deliveries: SubscriptionDelivery[] = [];

  const createSubscription = async (customer: User, status: Subscription['status']): Promise<Subscription> => {
    const row = await db.getRepository(Subscription).save({
      plan_id: plan.id, customer_id: customer.id, address_id: customer.id === customerA.id ? addressA.id : addressB.id,
      status, start_date: '2028-01-01', end_date: null, payment_method_id: null, payment_deadline: null,
      subtotal: '12.00', fee_amount: '0.00', total_price: '12.00',
    });
    subscriptions.push(row);
    return row;
  };

  const addDelivery = async (subscription: Subscription, delivery_date: string, status: SubscriptionDelivery['status'] = 'scheduled') => {
    const row = await db.getRepository(SubscriptionDelivery).save({ subscription_id: subscription.id, delivery_date, status });
    deliveries.push(row);
    return row;
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    db = app.get(DataSource);
    queue = app.get<Queue>(getQueueToken('notifications'));
    reminders = app.get(SubscriptionRemindersService);

    const todayRows = await db.query<Array<{ today: string; local_hour: number }>>(`
      SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD') AS today,
        EXTRACT(HOUR FROM CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Damascus')::integer AS local_hour
    `);
    const today = todayRows[0]!.today;
    const dueDate = addDays(today, 1);
    const futureDate = addDays(today, 2);

    const userValues = { first_name: 'اختبار', last_name: 'تذكير', password_hash: 'fixture' };
    customerA = await db.getRepository(User).save({ ...userValues, role: UserRole.CUSTOMER, phone: `ra${suffix.slice(0, 18)}` });
    customerB = await db.getRepository(User).save({ ...userValues, role: UserRole.CUSTOMER, phone: `rb${suffix.slice(0, 18)}` });
    category = await db.getRepository(Category).save({ name: `reminder-category-${suffix}`, status: 'active', allows_shipping: true });
    grandma = await db.getRepository(Grandma).save({ name: `reminder-grandma-${suffix}`, status: 'active' });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id, category_id: category.id, season_id: null, name: `reminder-product-${suffix}`,
      price: '12.00', sale_unit: 'صندوق', status: 'active', fulfillment_type: 'ready', stock: '10',
      allow_scheduling: false, channel_regular: true, channel_shipping: false, channel_event: false,
    });
    box = await db.getRepository(Box).save({ product_id: product.id, voice_message_id: null });
    plan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id, season_id: null, box_id: box.product_id, plan_type: 'weekly', name: `reminder-plan-${suffix}`,
      image_url: null, price: '12.00', duration_days: 14, deliveries_count: 2, availability_status: 'active',
    });
    zone = await createTestDeliveryZone(db, {
      name: `reminder-zone-${suffix}`,
      fee: '0.00',
      isActive: true,
    });
    addressA = await createTestAddress(db, {
      user_id: customerA.id, zone, street: 'Reminder A', phone: customerA.phone, is_default: true,
    });
    addressB = await createTestAddress(db, {
      user_id: customerB.id, zone, street: 'Reminder B', phone: customerB.phone, is_default: true,
    });

    const activeA = await createSubscription(customerA, 'active');
    const activeB = await createSubscription(customerB, 'active');
    const completed = await createSubscription(customerA, 'completed');
    const cancelled = await createSubscription(customerB, 'cancelled');
    await addDelivery(activeA, dueDate);
    await addDelivery(activeA, futureDate);
    await addDelivery(activeA, today);
    await addDelivery(activeA, dueDate, 'cancelled');
    await addDelivery(activeB, dueDate);
    await addDelivery(completed, dueDate);
    await addDelivery(cancelled, dueDate);
    await addDelivery(activeA, dueDate); // Retried by the real BullMQ worker.
    await addDelivery(activeB, dueDate); // Recovered by the periodic sweep.
    await addDelivery(activeB, dueDate, 'cancelled'); // Enabled by the exhausted-job recovery case.
    await addDelivery(activeA, futureDate); // Completed with no notification, then eligible after a date change.
    expect(todayRows[0]!.local_hour).toBeGreaterThanOrEqual(0);
  }, 30000);

  afterAll(async () => {
    if (db?.isInitialized) {
      const deliveryIds = deliveries.map(({ id }) => id);
      try {
        await queue?.pause();
        for (const id of deliveryIds) {
          const job = await queue?.getJob(`remind-delivery-${id}`);
          if (job) await job.remove();
          const retryJob = await queue?.getJob(`reminder-retry-${id}`);
          if (retryJob) await retryJob.remove();
        }
        const subscriptionIds = subscriptions.map(({ id }) => id);
        if (subscriptionIds.length) {
          await db.getRepository(Notification).delete({ subscription_id: In(subscriptionIds) });
          await db.getRepository(SubscriptionDelivery).delete({ subscription_id: In(subscriptionIds) });
          await db.getRepository(Subscription).delete(subscriptionIds);
        }
        if (addressA) await db.getRepository(Address).delete(addressA.id);
        if (addressB) await db.getRepository(Address).delete(addressB.id);
        if (zone) await db.getRepository(DeliveryZone).delete(zone.id);
        if (plan) await db.getRepository(SubscriptionPlan).delete(plan.id);
        if (box) await db.getRepository(Box).delete(box.product_id);
        if (product) await db.getRepository(Product).delete(product.id);
        if (grandma) await db.getRepository(Grandma).delete(grandma.id);
        if (category) await db.getRepository(Category).delete(category.id);
        if (customerA) await db.getRepository(User).delete(customerA.id);
        if (customerB) await db.getRepository(User).delete(customerB.id);
      } finally {
        await queue?.resume();
      }
    }
    if (app) await app.close();
    vi.restoreAllMocks();
  }, 30000);

  it('uses the migrated delivery link and applies Damascus due date, state, and delivery eligibility', async () => {
    const column = await db.query<Array<{ present: number }>>(`
      SELECT 1 AS present FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'notifications' AND column_name = 'subscription_delivery_id'
    `);
    expect(column).toHaveLength(1);
    const index = await db.query<Array<{ indexdef: string }>>(`
      SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'uq_subscription_delivery_reminder'
    `);
    expect(index[0]?.indexdef).toContain('subscription_delivery_id');
    expect(await queue.getJobScheduler('reminder-sweep')).toMatchObject({ name: 'reminder-sweep', every: 300_000 });

    const timing = await db.query<Array<{ today: string; local_hour: number }>>(`
      SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD') AS today,
        EXTRACT(HOUR FROM CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Damascus')::integer AS local_hour
    `);
    const tomorrow = addDays(timing[0]!.today, 1);
    const future = addDays(timing[0]!.today, 2);
    const rows = deliveries;
    const activeDue = rows[0]!;
    const futureDelivery = rows[1]!;
    const todayDelivery = rows[2]!;
    const cancelledDelivery = rows[3]!;
    const completedDelivery = rows[5]!;
    const cancelledSubscriptionDelivery = rows[6]!;

    expect(activeDue.delivery_date).toBe(tomorrow);
    expect(futureDelivery.delivery_date).toBe(future);
    const beforeDueTime = await damascusInstant(db, timing[0]!.today, '08:59:59');
    const afterDueTime = await damascusInstant(db, timing[0]!.today, '09:00:01');
    const clock = vi.spyOn(reminders, 'currentTime');
    clock.mockReturnValue(afterDueTime);
    await Promise.all([
      reminders.remind(futureDelivery.id),
      reminders.remind(todayDelivery.id),
      reminders.remind(cancelledDelivery.id),
      reminders.remind(completedDelivery.id),
      reminders.remind(cancelledSubscriptionDelivery.id),
    ]);
    clock.mockReturnValue(beforeDueTime);
    await reminders.remind(activeDue.id);
    expect(await db.getRepository(Notification).countBy({ subscription_delivery_id: activeDue.id })).toBe(0);
    clock.mockReturnValue(afterDueTime);
    const directDueCalls = await Promise.all([reminders.remind(activeDue.id), reminders.remind(activeDue.id)]);
    expect(directDueCalls).toEqual([undefined, undefined]);
    expect(await db.getRepository(Notification).countBy({ subscription_delivery_id: activeDue.id })).toBe(1);
    for (const delivery of [futureDelivery, todayDelivery, cancelledDelivery, completedDelivery, cancelledSubscriptionDelivery]) {
      expect(await db.getRepository(Notification).countBy({ subscription_delivery_id: delivery.id })).toBe(0);
    }
    const notification = await db.getRepository(Notification).findOneByOrFail({ subscription_delivery_id: activeDue.id });
    expect(notification).toMatchObject({
      user_id: customerA.id, subscription_id: subscriptions[0]!.id,
      type: NotificationType.SUBSCRIPTION_DELIVERY_UPCOMING,
    });
  });

  it('sweeps, retries, deduplicates, and recovers reminders with the actual BullMQ worker', async () => {
    const expectedDeliveryIds = [deliveries[4]!.id, deliveries[7]!.id, deliveries[8]!.id];
    const retryDeliveryId = deliveries[7]!.id;
    const recoveryDeliveryId = deliveries[8]!.id;
    const retrySuffix = suffix.slice(0, 20);
    const localDate = await db.query<Array<{ today: string }>>(`
      SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD') AS today
    `);
    vi.spyOn(reminders, 'currentTime').mockReturnValue(await damascusInstant(db, localDate[0]!.today, '09:00:01'));
    const sequenceName = `reminder_retry_seq_${retrySuffix}`;
    const triggerName = `reminder_retry_trg_${retrySuffix}`;
    const functionName = `reminder_retry_fn_${retrySuffix}`;
    await db.query(`CREATE SEQUENCE "${sequenceName}"`);
    await db.query(`CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.subscription_delivery_id = ${retryDeliveryId} AND nextval('"${sequenceName}"'::regclass) = 1 THEN
        RAISE EXCEPTION 'transient reminder insert failure';
      END IF;
      RETURN NEW;
    END; $$`);
    await db.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
    try {
      await queue.pause();
      await reminders.sweep();
      const standardRetry = await queue.getJob(`remind-delivery-${retryDeliveryId}`);
      const lostRecovery = await queue.getJob(`remind-delivery-${recoveryDeliveryId}`);
      expect(standardRetry).toBeTruthy();
      expect(lostRecovery).toBeTruthy();
      await standardRetry!.remove();
      await lostRecovery!.remove();

      await reminders.sweep();
      expect(await queue.getJob(`remind-delivery-${recoveryDeliveryId}`)).toBeTruthy();
      await queue.add('delivery-reminder', { deliveryId: retryDeliveryId }, {
        jobId: `reminder-retry-${retryDeliveryId}`, attempts: 2,
        backoff: { type: 'fixed', delay: 100 }, removeOnComplete: false, removeOnFail: false,
      });
      await queue.resume();

      const notifications = await Promise.all(expectedDeliveryIds.map((id) => waitForNotification(db, id)));
      expect(notifications.every(Boolean)).toBe(true);
      expect(notifications[0]).toMatchObject({ subscription_delivery_id: deliveries[4]!.id, user_id: customerB.id });
      expect(notifications[1]).toMatchObject({ subscription_delivery_id: retryDeliveryId, user_id: customerA.id });
      expect(notifications[2]).toMatchObject({ subscription_delivery_id: recoveryDeliveryId, user_id: customerB.id });
      const retryJob = await queue.getJob(`reminder-retry-${retryDeliveryId}`) as Job | undefined;
      expect(retryJob?.attemptsMade).toBeGreaterThanOrEqual(1);
      const attempts = await db.query<Array<{ last_value: string }>>(`SELECT last_value::text FROM "${sequenceName}"`);
      expect(Number(attempts[0]?.last_value)).toBeGreaterThanOrEqual(2);
      for (const id of expectedDeliveryIds) {
        expect(await db.getRepository(Notification).countBy({
          subscription_delivery_id: id, type: NotificationType.SUBSCRIPTION_DELIVERY_UPCOMING,
        })).toBe(1);
      }
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON notifications`);
      await db.query(`DROP FUNCTION IF EXISTS "${functionName}"()`);
      await db.query(`DROP SEQUENCE IF EXISTS "${sequenceName}"`);
      await queue.resume();
    }
  }, 20000);

  it('requeues retained failed and completed jobs after their deliveries become eligible again', async () => {
    const failedDeliveryId = deliveries[9]!.id;
    const completedDeliveryId = deliveries[10]!.id;
    await db.getRepository(SubscriptionDelivery).update({ id: failedDeliveryId }, { status: 'scheduled' });
    const retrySuffix = suffix.slice(0, 20);
    const sequenceName = `reminder_recover_seq_${retrySuffix}`;
    const triggerName = `reminder_recover_trg_${retrySuffix}`;
    const functionName = `reminder_recover_fn_${retrySuffix}`;
    const localTime = await db.query<Array<{ today: string }>>(`
      SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Damascus', 'YYYY-MM-DD') AS today
    `);
    vi.spyOn(reminders, 'currentTime').mockReturnValue(await damascusInstant(db, localTime[0]!.today, '09:00:01'));
    await db.query(`CREATE SEQUENCE "${sequenceName}"`);
    await db.query(`CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.subscription_delivery_id = ${failedDeliveryId} AND nextval('"${sequenceName}"'::regclass) = 1 THEN
        RAISE EXCEPTION 'transient exhausted reminder failure';
      END IF;
      RETURN NEW;
    END; $$`);
    await db.query(`CREATE TRIGGER "${triggerName}" BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`);
    try {
      const completedJobId = `remind-delivery-${completedDeliveryId}`;
      await queue.add('delivery-reminder', { deliveryId: completedDeliveryId }, {
        jobId: completedJobId, attempts: 1, removeOnComplete: false, removeOnFail: false,
      });
      expect(await waitForJobState(queue, completedJobId, 'completed')).toBe('completed');
      expect(await db.getRepository(Notification).countBy({ subscription_delivery_id: completedDeliveryId })).toBe(0);

      await db.getRepository(SubscriptionDelivery).update(
        { id: completedDeliveryId }, { delivery_date: addDays(localTime[0]!.today, 1) },
      );

      const failedJobId = `remind-delivery-${failedDeliveryId}`;
      await queue.add('delivery-reminder', { deliveryId: failedDeliveryId }, {
        jobId: failedJobId, attempts: 1, removeOnComplete: false, removeOnFail: false,
      });
      expect(await waitForJobState(queue, failedJobId, 'failed')).toBe('failed');
      expect(await db.getRepository(Notification).countBy({ subscription_delivery_id: failedDeliveryId })).toBe(0);

      await reminders.sweep();
      const [failedRecovered, completedRecovered] = await Promise.all([
        waitForNotification(db, failedDeliveryId), waitForNotification(db, completedDeliveryId),
      ]);
      expect(failedRecovered).toMatchObject({
        subscription_delivery_id: failedDeliveryId, user_id: customerB.id,
      });
      expect(completedRecovered).toMatchObject({
        subscription_delivery_id: completedDeliveryId, user_id: customerA.id,
      });
      expect(await waitForJobState(queue, failedJobId, 'completed')).toBe('completed');
      expect(await waitForJobState(queue, completedJobId, 'completed')).toBe('completed');
      const attempts = await db.query<Array<{ last_value: string }>>(`SELECT last_value::text FROM "${sequenceName}"`);
      expect(Number(attempts[0]?.last_value)).toBeGreaterThanOrEqual(2);
      expect(await db.getRepository(Notification).countBy({ subscription_delivery_id: failedDeliveryId })).toBe(1);
      expect(await db.getRepository(Notification).countBy({ subscription_delivery_id: completedDeliveryId })).toBe(1);
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON notifications`);
      await db.query(`DROP FUNCTION IF EXISTS "${functionName}"()`);
      await db.query(`DROP SEQUENCE IF EXISTS "${sequenceName}"`);
    }
  }, 20000);
});
