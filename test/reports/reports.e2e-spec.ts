import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../project/src/app.module.js';
import { createDataSourceOptions } from '../../project/src/database/database.config.js';
import { createValidationPipe } from '../../project/src/common/create-validation-pipe.js';
import { HttpExceptionFilter } from '../../project/src/common/filters/http-exception.filter.js';
import { Box } from '../../project/src/modules/catalog/entities/box.entity.js';
import { Category } from '../../project/src/modules/catalog/entities/category.entity.js';
import { Product } from '../../project/src/modules/catalog/entities/product.entity.js';
import { Address } from '../../project/src/modules/identity/entities/address.entity.js';
import { Permission } from '../../project/src/modules/identity/entities/permission.entity.js';
import { SystemSetting } from '../../project/src/modules/identity/entities/system-setting.entity.js';
import { UserPermission } from '../../project/src/modules/identity/entities/user-permission.entity.js';
import { User, UserRole, UserStatus } from '../../project/src/modules/identity/entities/user.entity.js';
import { Grandma } from '../../project/src/modules/grandmas/entities/grandma.entity.js';
import { DeliveryZone } from '../../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from '../helpers/address.fixture.js';
import { createTestDeliveryZone } from '../helpers/delivery-zone.fixture.js';
import { OrderItem } from '../../project/src/modules/orders/entities/order-item.entity.js';
import { OrderStatusHistory } from '../../project/src/modules/orders/entities/order-status-history.entity.js';
import { Order } from '../../project/src/modules/orders/entities/order.entity.js';
import { SubscriptionDelivery } from '../../project/src/modules/subscriptions/entities/subscription-delivery.entity.js';
import { SubscriptionPlan } from '../../project/src/modules/subscriptions/entities/subscription-plan.entity.js';
import { Subscription } from '../../project/src/modules/subscriptions/entities/subscription.entity.js';
import { uniqueTestPhone } from '../helpers/unique-phone.js';

vi.hoisted(() => {
  process.env.NODE_ENV ??= 'test';
  process.env.JWT_ACCESS_SECRET ??= '0123456789abcdef0123456789abcdef';
  process.env.REDIS_URL ??= 'redis://localhost:6379';
  process.env.SMS_PROVIDER ??= 'console';
  process.env.PUBLIC_WEB_ORIGIN ??= 'https://monat.example.test';
});

vi.mock('../../project/src/common/throttler-redis.storage.js', () => ({
  RedisThrottlerStorage: class {
    increment() { throw new Error('Reports E2E does not use auth throttling'); }
  },
}));

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('Reports E2E requires a configured _test database');
}

(configured ? describe : describe.skip)('Dashboard and reports E2E', () => {
  let app: INestApplication;
  let db: DataSource;
  let superAdmin: User;
  let reportAdmin: User;
  let statsAdmin: User;
  let noKeyAdmin: User;
  let customer: User;
  let grandma: Grandma;
  let category: Category;
  let product: Product;
  let box: Box;
  let plan: SubscriptionPlan;
  let zone: DeliveryZone;
  let address: Address;
  let order: Order;
  let activeSubscription: Subscription;
  let completedSubscription: Subscription;
  let settingBefore: SystemSetting | null;
  let settingCreated = false;

  const dateFrom = '2099-01-10';
  const dateTo = '2099-01-10';
  const permissionKeys = [
    'reports.orders_sales',
    'reports.subscriptions',
    'reports.grandma_dues',
    'dashboard.view_stats',
  ];

  const tokenFor = (id: number) => new JwtService().sign({ sub: id }, {
    secret: app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
    algorithm: 'HS256',
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider('TypeOrmModuleOptions')
      .useValue({ ...createDataSourceOptions(), entities: [], autoLoadEntities: true })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    db = app.get(DataSource);

    const users = db.getRepository(User);
    superAdmin = await users.save({
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      first_name: 'سوبر',
      last_name: 'اختبار',
      phone: uniqueTestPhone(),
      password_hash: 'test-only',
    });
    reportAdmin = await users.save({
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      first_name: 'تقارير',
      last_name: 'اختبار',
      phone: uniqueTestPhone(),
      password_hash: 'test-only',
    });
    statsAdmin = await users.save({
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      first_name: 'إحصاء',
      last_name: 'اختبار',
      phone: uniqueTestPhone(),
      password_hash: 'test-only',
    });
    noKeyAdmin = await users.save({
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      first_name: 'بدون',
      last_name: 'صلاحية',
      phone: uniqueTestPhone(),
      password_hash: 'test-only',
    });
    customer = await users.save({
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      first_name: 'عميل',
      last_name: 'اختبار',
      phone: uniqueTestPhone(),
      password_hash: 'test-only',
    });

    for (const key of permissionKeys) {
      await db.getRepository(Permission).createQueryBuilder()
        .insert().values({ key }).orIgnore().execute();
    }
    const allPermissions = await db.getRepository(Permission).find({
      where: { key: In(permissionKeys) },
    });
    const permissionByKey = new Map(allPermissions.map((row) => [row.key, row]));
    await db.getRepository(UserPermission).save([
      { user_id: reportAdmin.id, permission_id: permissionByKey.get('reports.orders_sales')!.id },
      { user_id: reportAdmin.id, permission_id: permissionByKey.get('reports.subscriptions')!.id },
      { user_id: reportAdmin.id, permission_id: permissionByKey.get('reports.grandma_dues')!.id },
      { user_id: reportAdmin.id, permission_id: permissionByKey.get('dashboard.view_stats')!.id },
      { user_id: statsAdmin.id, permission_id: permissionByKey.get('dashboard.view_stats')!.id },
    ]);

    grandma = await db.getRepository(Grandma).save({
      name: `reports-grandma-${Date.now()}-${process.pid}`,
      status: 'active',
    });
    category = await db.getRepository(Category).save({
      name: `reports-category-${Date.now()}-${process.pid}`,
      status: 'active',
      allows_shipping: true,
      system_key: null,
    });
    product = await db.getRepository(Product).save({
      grandma_id: grandma.id,
      category_id: category.id,
      season_id: null,
      name: `reports-product-${Date.now()}-${process.pid}`,
      price: '50.00',
      sale_unit: 'قطعة',
      status: 'active',
      fulfillment_type: 'ready',
      stock: '20',
      allow_scheduling: false,
      channel_regular: true,
      channel_shipping: false,
      channel_event: false,
    });
    box = await db.getRepository(Box).save({
      product_id: product.id,
      voice_message_id: null,
    });
    plan = await db.getRepository(SubscriptionPlan).save({
      grandma_id: grandma.id,
      season_id: null,
      box_id: box.product_id,
      plan_type: 'weekly',
      name: `reports-plan-${Date.now()}-${process.pid}`,
      image_url: null,
      price: '30.00',
      duration_days: 21,
      deliveries_count: 3,
      availability_status: 'active',
    });
    zone = await createTestDeliveryZone(db, {
      name: `reports-zone-${Date.now()}-${process.pid}`,
      fee: '0.00',
      isActive: true,
    });
    address = await createTestAddress(db, {
      user_id: customer.id,
      zone,
      street: 'شارع الاختبار',
      phone: customer.phone,
      is_default: true,
    });

    const settings = db.getRepository(SystemSetting);
    settingBefore = await settings.findOneBy({ id: 1 });
    settingCreated = !settingBefore;
    await settings.save({
      id: 1,
      platform_name: settingBefore?.platform_name ?? 'MONAT اختبار',
      currency: settingBefore?.currency ?? 'SYP',
      payment_deadline_minutes: settingBefore?.payment_deadline_minutes ?? 30,
      commission_rate: '10.00',
      updated_at: settingBefore?.updated_at ?? new Date(),
    });

    order = await db.getRepository(Order).save({
      customer_id: customer.id,
      grandma_id: grandma.id,
      order_type: 'regular',
      is_scheduled: false,
      is_gift: false,
      status: 'delivered',
      payment_status: 'paid',
      payment_method_id: null,
      address_id: address.id,
      delivery_date: dateFrom,
      delivery_period_id: null,
      prepare_start_date: null,
      subtotal: '100.00',
      fee_amount: '7.50',
      total_amount: '107.50',
      customer_notes: null,
      delivery_responsible_note: null,
      cancel_reason: null,
      inventory_held: false,
    });
    await db.getRepository(OrderItem).save({
      order_id: order.id,
      product_id: product.id,
      product_name: product.name,
      quantity: '2',
      unit_price: '50.00',
    });
    await db.query(`UPDATE orders SET created_at = $1 WHERE id = $2`, [
      new Date(`${dateFrom}T12:00:00.000Z`),
      order.id,
    ]);

    activeSubscription = await db.getRepository(Subscription).save({
      plan_id: plan.id,
      customer_id: customer.id,
      address_id: address.id,
      status: 'active',
      start_date: dateFrom,
      end_date: '2099-02-10',
      payment_method_id: null,
      payment_deadline: null,
      subtotal: '30.00',
      fee_amount: '3.00',
      total_price: '33.00',
    });
    completedSubscription = await db.getRepository(Subscription).save({
      plan_id: plan.id,
      customer_id: customer.id,
      address_id: address.id,
      status: 'completed',
      start_date: dateFrom,
      end_date: dateTo,
      payment_method_id: null,
      payment_deadline: null,
      subtotal: '30.00',
      fee_amount: '3.00',
      total_price: '33.00',
    });
    await db.query(`UPDATE subscriptions SET created_at = $1 WHERE id = ANY($2::int[])`, [
      new Date(`${dateFrom}T12:00:00.000Z`),
      [activeSubscription.id, completedSubscription.id],
    ]);
    await db.getRepository(SubscriptionDelivery).save({
      subscription_id: activeSubscription.id,
      delivery_date: dateFrom,
      status: 'delivered',
      updated_at: new Date(`${dateFrom}T12:00:00.000Z`),
    });
  }, 120_000);

  afterAll(async () => {
    if (db?.isInitialized) {
      if (order?.id) {
        await db.getRepository(OrderItem).delete({ order_id: order.id });
        await db.getRepository(OrderStatusHistory).delete({ order_id: order.id });
        await db.getRepository(Order).delete(order.id);
      }
      if (activeSubscription?.id || completedSubscription?.id) {
        const subscriptionIds = [activeSubscription?.id, completedSubscription?.id].filter((id): id is number => Boolean(id));
        await db.getRepository(SubscriptionDelivery).delete({ subscription_id: In(subscriptionIds) });
        await db.getRepository(Subscription).delete(subscriptionIds);
      }
      if (plan?.id) await db.getRepository(SubscriptionPlan).delete(plan.id);
      if (box?.product_id) await db.getRepository(Box).delete(box.product_id);
      if (product?.id) await db.getRepository(Product).delete(product.id);
      if (category?.id) await db.getRepository(Category).delete(category.id);
      if (address?.id) await db.getRepository(Address).delete(address.id);
      if (zone?.id) await db.getRepository(DeliveryZone).delete(zone.id);

      const users = [superAdmin, reportAdmin, statsAdmin, noKeyAdmin, customer].filter((row) => row?.id);
      const userIds = users.map((row) => row!.id);
      if (userIds.length) {
        await db.getRepository(UserPermission).delete({ user_id: In(userIds) });
        await db.getRepository(User).delete(userIds);
      }
      const permissions = await db.getRepository(Permission).find({ where: { key: In(permissionKeys) } });
      if (permissions.length) await db.getRepository(Permission).delete(permissions.map((row) => row.id));
      if (grandma?.id) await db.getRepository(Grandma).delete(grandma.id);

      if (settingBefore) {
        await db.getRepository(SystemSetting).save(settingBefore);
      } else if (settingCreated) {
        await db.getRepository(SystemSetting).delete(1);
      }
    }
    await app?.close();
  }, 120_000);

  it('returns 401 without a token and 403 for customers and admins without report keys', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/dashboard').expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/sales').query({ date_from: dateFrom, date_to: dateTo }).expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/subscriptions').query({ date_from: dateFrom, date_to: dateTo }).expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/grandma-dues').query({ date_from: dateFrom, date_to: dateTo }).expect(401);

    const noKeyToken = tokenFor(noKeyAdmin.id);
    await request(app.getHttpServer()).get('/api/v1/admin/dashboard').auth(noKeyToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/sales').query({ date_from: dateFrom, date_to: dateTo }).auth(noKeyToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/subscriptions').query({ date_from: dateFrom, date_to: dateTo }).auth(noKeyToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/grandma-dues').query({ date_from: dateFrom, date_to: dateTo }).auth(noKeyToken, { type: 'bearer' }).expect(403);

    const customerToken = tokenFor(customer.id);
    await request(app.getHttpServer()).get('/api/v1/admin/dashboard').auth(customerToken, { type: 'bearer' }).expect(403);
  });

  it('returns hand-computed sales, subscription and grandma dues reports', async () => {
    const token = tokenFor(reportAdmin.id);

    const sales = await request(app.getHttpServer()).get('/api/v1/admin/reports/sales')
      .query({ date_from: dateFrom, date_to: dateTo, grandma_id: grandma.id, page: 1, limit: 20 })
      .auth(token, { type: 'bearer' }).expect(200);
    expect(sales.body.data).toHaveLength(1);
    expect(sales.body.data[0]).toMatchObject({
      order_type: 'regular',
      grandma: { id: String(grandma.id), name: grandma.name },
      orders_count: 1,
      subtotal: 100,
      fees: 7.5,
      total: 107.5,
    });

    const subscriptions = await request(app.getHttpServer()).get('/api/v1/admin/reports/subscriptions')
      .query({ date_from: dateFrom, date_to: dateTo })
      .auth(token, { type: 'bearer' }).expect(200);
    expect(subscriptions.body).toMatchObject({
      date_from: dateFrom,
      date_to: dateTo,
      active_count: 1,
      completed_count: 1,
      delivered_deliveries_count: 1,
    });

    const dues = await request(app.getHttpServer()).get('/api/v1/admin/reports/grandma-dues')
      .query({ date_from: dateFrom, date_to: dateTo, grandma_id: grandma.id, page: 1, limit: 20 })
      .auth(token, { type: 'bearer' }).expect(200);
    expect(dues.body.commission_rate).toBe(10);
    expect(dues.body.data).toHaveLength(1);
    expect(dues.body.data[0]).toMatchObject({
      grandma: { id: String(grandma.id), name: grandma.name },
      orders_value: 100,
      subscriptions_value: 10,
      total_value: 110,
      platform_share: 11,
      grandma_due: 99,
    });
  });

  it('lets super_admin bypass report and dashboard keys', async () => {
    const token = tokenFor(superAdmin.id);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/sales')
      .query({ date_from: dateFrom, date_to: dateTo })
      .auth(token, { type: 'bearer' }).expect(200);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/subscriptions')
      .query({ date_from: dateFrom, date_to: dateTo })
      .auth(token, { type: 'bearer' }).expect(200);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/grandma-dues')
      .query({ date_from: dateFrom, date_to: dateTo })
      .auth(token, { type: 'bearer' }).expect(200);

    const dashboard = await request(app.getHttpServer()).get('/api/v1/admin/dashboard')
      .auth(token, { type: 'bearer' }).expect(200);
    expect(dashboard.body).toHaveProperty('stats');
    expect(dashboard.body).toHaveProperty('needs_attention');
    expect(dashboard.body).toHaveProperty('latest_orders');
    expect(dashboard.body).toHaveProperty('upcoming_deliveries');
  });

  it('omits dashboard blocks for an admin with only the stats key', async () => {
    const dashboard = await request(app.getHttpServer()).get('/api/v1/admin/dashboard')
      .auth(tokenFor(statsAdmin.id), { type: 'bearer' }).expect(200);

    expect(dashboard.body).toHaveProperty('stats');
    expect(dashboard.body).not.toHaveProperty('needs_attention');
    expect(dashboard.body).not.toHaveProperty('latest_orders');
    expect(dashboard.body).not.toHaveProperty('upcoming_deliveries');
  });

  it('rejects reversed report ranges', async () => {
    const token = tokenFor(reportAdmin.id);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/sales')
      .query({ date_from: '2099-01-11', date_to: '2099-01-10' })
      .auth(token, { type: 'bearer' }).expect(422);
    await request(app.getHttpServer()).get('/api/v1/admin/reports/subscriptions')
      .query({ date_from: '2099-01-11', date_to: '2099-01-10' })
      .auth(token, { type: 'bearer' }).expect(422);
  });
});
