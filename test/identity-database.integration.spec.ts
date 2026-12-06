import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, IsNull, QueryFailedError } from 'typeorm';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import dataSource from '../project/src/database/data-source.js';
import { ClearSystemSettingLaunchNumericDefaults1796002000002 } from '../project/src/database/migrations/1796002000002-ClearSystemSettingLaunchNumericDefaults.js';
import { CreateAddressesTable1796002000001 } from '../project/src/database/migrations/1796002000001-CreateAddressesTable.js';
import { SeedIdentityPermissionsAndSystemSettings1796002000000 } from '../project/src/database/migrations/1796002000000-SeedIdentityPermissionsAndSystemSettings.js';
import { RemoveUnusedCustomerPermissions1796002000016 } from '../project/src/database/migrations/1796002000016-RemoveUnusedCustomerPermissions.js';
import { CreateOrdersTables1796002000004 } from '../project/src/database/migrations/1796002000004-CreateOrdersTables.js';
import { CreateSubscriptionsTables1796002000005 } from '../project/src/database/migrations/1796002000005-CreateSubscriptionsTables.js';
import { CreatePaymentTransactionsAndRefunds1796002000006 } from '../project/src/database/migrations/1796002000006-CreatePaymentTransactionsAndRefunds.js';
import { CreateReviewsTable1796002000007 } from '../project/src/database/migrations/1796002000007-CreateReviewsTable.js';
import { LinkNotificationsToSubscriptionDeliveries1796002000009 } from '../project/src/database/migrations/1796002000009-LinkNotificationsToSubscriptionDeliveries.js';
import { Address } from '../project/src/modules/identity/entities/address.entity.js';
import { AddressesService } from '../project/src/modules/identity/addresses/addresses.service.js';
import { PERMISSION_KEYS } from '../project/src/modules/identity/constants/permission-keys.js';
import { SYSTEM_SETTING_SEED } from '../project/src/modules/identity/constants/system-setting-seed.js';
import { City } from '../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../project/src/modules/delivery/entities/delivery-zone.entity.js';
import { createTestAddress } from './helpers/address.fixture.js';
import { createTestDeliveryZone } from './helpers/delivery-zone.fixture.js';
import { Permission } from '../project/src/modules/identity/entities/permission.entity.js';
import { SystemSetting } from '../project/src/modules/identity/entities/system-setting.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import {
  describeIsolatedReversibility,
  withIsolatedMigrationDatabase,
} from './helpers/isolated-migration-database.js';
import { uniqueTestPhone } from './helpers/unique-phone.js';

const configured =
  process.env.NODE_ENV === 'test' &&
  Boolean(process.env.DB_DATABASE?.endsWith('_test')) &&
  Boolean(process.env.DB_HOST) &&
  Boolean(process.env.DB_USERNAME) &&
  process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !configured) {
  throw new Error('A configured test database is required');
}

const describeDatabase = configured ? describe : describe.skip;

function migrationFileExists(fragment: string): boolean {
  const directory = path.resolve(process.cwd(), 'src/database/migrations');
  return readdirSync(directory).some((name) => name.includes(fragment));
}

describeDatabase('Identity database layer (Step 1)', () => {
  let db: DataSource;
  let zone: DeliveryZone;
  let user: User;

  beforeAll(async () => {
    db = new DataSource({
      ...createDataSourceOptions(undefined, false),
      entities: [User, Permission, SystemSetting, City, DeliveryZone, Address],
    });
    await db.initialize();
    const restoreRunner = db.createQueryRunner();
    await restoreRunner.connect();
    try {
      await new SeedIdentityPermissionsAndSystemSettings1796002000000().up(restoreRunner);
      await new RemoveUnusedCustomerPermissions1796002000016().up(restoreRunner);
    } finally {
      await restoreRunner.release();
    }
    zone = await createTestDeliveryZone(db, {
      name: `identity-db-zone-${Date.now()}-${process.pid}`,
      fee: '5.00',
      isActive: true,
    });
    user = await db.getRepository(User).save({
      role: UserRole.CUSTOMER,
      first_name: 'اختبار',
      last_name: 'عنوان',
      phone: uniqueTestPhone(),
      password_hash: 'hashed',
      status: UserStatus.ACTIVE,
    });
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    if (user?.id) {
      await db.getRepository(Address).delete({ user_id: user.id });
      await db.getRepository(User).delete(user.id);
    }
    if (zone?.id) await db.getRepository(DeliveryZone).delete(zone.id);
    await db.destroy();
  });

  it('discovers the new migrations in the CLI DataSource', () => {
    expect(migrationFileExists('1796002000000-SeedIdentityPermissionsAndSystemSettings')).toBe(true);
    expect(migrationFileExists('1796002000001-CreateAddressesTable')).toBe(true);
    expect(migrationFileExists('1796002000002-ClearSystemSettingLaunchNumericDefaults')).toBe(
      true,
    );
    const migrations = dataSource.options.migrations as string[];
    expect(migrations.join('/')).toMatch(/migrations[/\\]\*\.ts$/);
  });

  it('seeds exactly the 24 active permission keys', async () => {
    const rows = await db.getRepository(Permission).find({ order: { key: 'ASC' } });
    const keys = rows.map((row) => row.key);
    expect(keys).toEqual([...PERMISSION_KEYS].sort());
    expect(keys).toHaveLength(24);
  });

  it('seeds the approved system settings singleton', async () => {
    const setting = await db.getRepository(SystemSetting).findOneByOrFail({ id: 1 });
    expect(setting.platform_name).toBe(SYSTEM_SETTING_SEED.platform_name);
    expect(setting.currency).toBe('SYP');
    expect(setting.payment_deadline_minutes).toBeNull();
    expect(setting.commission_rate).toBeNull();
  });

  it('does not duplicate permission or settings rows when seed SQL is re-run', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    try {
      const seed = new SeedIdentityPermissionsAndSystemSettings1796002000000();
      await seed.up(runner);
      await seed.up(runner);
      await new RemoveUnusedCustomerPermissions1796002000016().up(runner);
    } finally {
      await runner.release();
    }
    const permissionCount = await db.getRepository(Permission).count();
    expect(permissionCount).toBe(24);
    const settingsCount = await db.getRepository(SystemSetting).count();
    expect(settingsCount).toBe(1);
  });

  it('removes and restores the legacy customer permission keys cleanly', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    const cleanup = new RemoveUnusedCustomerPermissions1796002000016();
    try {
      await cleanup.up(runner);
      const removed = await db.getRepository(Permission).findBy([
        { key: 'customers.view_addresses' },
        { key: 'customers.view_orders_subscriptions' },
      ]);
      expect(removed).toEqual([]);

      await cleanup.down(runner);
      const restored = await db.getRepository(Permission).find({
        where: [
          { key: 'customers.view_addresses' },
          { key: 'customers.view_orders_subscriptions' },
        ],
        order: { key: 'ASC' },
      });
      expect(restored.map((row) => row.key)).toEqual([
        'customers.view_addresses',
        'customers.view_orders_subscriptions',
      ]);

      await cleanup.up(runner);
      expect(await db.getRepository(Permission).count()).toBe(24);
    } finally {
      await cleanup.up(runner);
      await runner.release();
    }
  });

  it('exposes the addresses table, partial indexes, and foreign keys', async () => {
    const columns = await db.query<{ column_name: string }[]>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'addresses'
       ORDER BY ordinal_position`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      'id',
      'user_id',
      'delivery_zone_id',
      'city',
      'street',
      'access_details',
      'phone',
      'is_default',
      'created_at',
      'updated_at',
      'deleted_at',
      'city_id',
    ]);

    const indexes = await db.query<{ indexname: string }[]>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'addresses'`,
    );
    const names = indexes.map((row) => row.indexname);
    expect(names).toContain('idx_addresses_active_by_user');
    expect(names).toContain('uq_user_default_address');
  });

  it('allows multiple addresses per user and enforces one active default', async () => {
    const repo = db.getRepository(Address);
    const first = await createTestAddress(db, {
      user_id: user.id,
      zone,
      street: 'الشارع 1',
      phone: user.phone,
      is_default: true,
    });
    const second = await createTestAddress(db, {
      user_id: user.id,
      zone,
      street: 'الشارع 2',
      phone: user.phone,
      is_default: false,
    });
    expect(second.id).not.toBe(first.id);

    await expect(
      repo.save({
        user_id: user.id,
        delivery_zone_id: zone.id,
        city_id: zone.cityId,
        city: 'دمشق',
        street: 'الشارع 3',
        phone: user.phone,
        is_default: true,
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await repo.delete([first.id, second.id]);
  });

  it('enforces the sixth-address limit and excludes soft-deleted rows', async () => {
    const service = new AddressesService(db);
    const repo = db.getRepository(Address);
    await repo.delete({ user_id: user.id });

    for (let index = 1; index <= 5; index += 1) {
      await service.create(user.id, {
        delivery_zone_id: zone.id,
        city_id: zone.cityId,
        street: `عنوان ${index}`,
        phone: user.phone,
        access_details: null,
        is_default: index === 1,
      });
    }

    await expect(service.create(user.id, {
      delivery_zone_id: zone.id,
      city_id: zone.cityId,
      street: 'العنوان السادس',
      phone: user.phone,
      is_default: false,
    })).rejects.toMatchObject({ status: 409, response: { code: 'ADDRESS_LIMIT_REACHED' } });

    const active = await repo.find({ where: { user_id: user.id, deleted_at: IsNull() } });
    active[0].deleted_at = new Date();
    await repo.save(active[0]);

    await expect(service.create(user.id, {
      delivery_zone_id: zone.id,
      city_id: zone.cityId,
      street: 'بعد الحذف',
      phone: user.phone,
      is_default: false,
    })).resolves.toBeDefined();

    await repo.delete({ user_id: user.id });
  });

  it('serializes simultaneous address creates without exceeding five', async () => {
    const service = new AddressesService(db);
    const repo = db.getRepository(Address);
    await repo.delete({ user_id: user.id });

    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, index) => service.create(user.id, {
      delivery_zone_id: zone.id,
      city_id: zone.cityId,
      street: `متزامن ${index + 1}`,
      phone: user.phone,
      is_default: false,
    })));

    const activeCount = await repo.count({ where: { user_id: user.id, deleted_at: IsNull() } });
    expect(activeCount).toBeLessThanOrEqual(5);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(5);

    await repo.delete({ user_id: user.id });
  });

  it('rejects invalid foreign keys on addresses', async () => {
    const repo = db.getRepository(Address);
    await expect(
      repo.save({
        user_id: user.id + 9_000_000,
        delivery_zone_id: zone.id,
        city_id: zone.cityId,
        city: 'دمشق',
        street: 'الشارع',
        phone: user.phone,
        is_default: false,
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);

    await expect(
      repo.save({
        user_id: user.id,
        delivery_zone_id: zone.id + 9_000_000,
        city_id: zone.cityId,
        city: 'دمشق',
        street: 'الشارع',
        phone: user.phone,
        is_default: false,
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('refuses to restore NOT NULL on launch numerics while they are still NULL', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    const migration = new ClearSystemSettingLaunchNumericDefaults1796002000002();
    try {
      await expect(migration.down(runner)).rejects.toThrow(
        /Cannot restore NOT NULL on system_settings/,
      );
    } finally {
      await runner.release();
    }
  });

  it('rolls back launch-numeric NOT NULL only after approved values are present', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    const migration = new ClearSystemSettingLaunchNumericDefaults1796002000002();
    try {
      await db.query(
        `UPDATE system_settings
         SET payment_deadline_minutes = 60, commission_rate = 10.00
         WHERE id = 1`,
      );
      await migration.down(runner);

      const columns = await db.query<{ column_name: string; is_nullable: string }[]>(
        `SELECT column_name, is_nullable
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'system_settings'
           AND column_name IN ('payment_deadline_minutes', 'commission_rate')
         ORDER BY column_name`,
      );
      expect(columns.every((row) => row.is_nullable === 'NO')).toBe(true);

      await migration.up(runner);
      const setting = await db.getRepository(SystemSetting).findOneByOrFail({ id: 1 });
      expect(setting.payment_deadline_minutes).toBeNull();
      expect(setting.commission_rate).toBeNull();
    } finally {
      await runner.release();
    }
  });

  it('rolls back seeded permissions without touching unrelated permission rows', async () => {
    const extraKey = `synthetic.permission.${process.pid}`;
    await db.getRepository(Permission).save({ key: extraKey });
    const runner = db.createQueryRunner();
    await runner.connect();
    const seed = new SeedIdentityPermissionsAndSystemSettings1796002000000();
    try {
      await seed.down(runner);
      const remaining = await db.getRepository(Permission).find({ order: { key: 'ASC' } });
      expect(remaining.map((row) => row.key)).toEqual([extraKey]);
      await seed.up(runner);
      const keys = (await db.getRepository(Permission).find({ order: { key: 'ASC' } })).map(
        (row) => row.key,
      );
      expect(keys).toEqual([...new Set([...PERMISSION_KEYS, extraKey])].sort());
    } finally {
      await seed.up(runner);
      await new RemoveUnusedCustomerPermissions1796002000016().up(runner);
      await runner.release();
      await db.getRepository(Permission).delete({ key: extraKey });
    }
  });
});

describeIsolatedReversibility('Addresses migration reversibility (isolated database)', () => {
  it('rolls back the addresses migration down and up', async () => {
    await withIsolatedMigrationDatabase(
      'addresses',
      [User, City, DeliveryZone],
      async (isolatedDb) => {
        const zone = await createTestDeliveryZone(isolatedDb, {
          name: `addresses-rev-zone-${Date.now()}-${process.pid}`,
          fee: '5.00',
          isActive: true,
        });
        const user = await isolatedDb.getRepository(User).save({
          role: UserRole.CUSTOMER,
          first_name: 'عنوان',
          last_name: 'عزل',
          phone: uniqueTestPhone(),
          password_hash: 'hashed',
          status: UserStatus.ACTIVE,
        });

        const runner = isolatedDb.createQueryRunner();
        await runner.connect();
        const reviewsMigration = new CreateReviewsTable1796002000007();
        const paymentsMigration = new CreatePaymentTransactionsAndRefunds1796002000006();
        const subscriptionsMigration = new CreateSubscriptionsTables1796002000005();
        const reminderLinkMigration = new LinkNotificationsToSubscriptionDeliveries1796002000009();
        const ordersMigration = new CreateOrdersTables1796002000004();
        const migration = new CreateAddressesTable1796002000001();
        let addressesRestored = true;
        let dependentsRolledBack = false;
        let reminderLinkRolledBack = false;
        try {
          await reminderLinkMigration.down(runner);
          reminderLinkRolledBack = true;
          await reviewsMigration.down(runner);
          await paymentsMigration.down(runner);
          await subscriptionsMigration.down(runner);
          await ordersMigration.down(runner);
          dependentsRolledBack = true;
          await migration.down(runner);
          addressesRestored = false;
          const missing = await isolatedDb.query<{ exists: boolean }[]>(
            `SELECT to_regclass('public.addresses') IS NOT NULL AS exists`,
          );
          expect(missing[0]?.exists).toBe(false);

          expect(await isolatedDb.getRepository(User).countBy({ id: user.id })).toBe(1);
          expect(await isolatedDb.getRepository(DeliveryZone).countBy({ id: zone.id })).toBe(1);

          await migration.up(runner);
          addressesRestored = true;
          const present = await isolatedDb.query<{ exists: boolean }[]>(
            `SELECT to_regclass('public.addresses') IS NOT NULL AS exists`,
          );
          expect(present[0]?.exists).toBe(true);
        } finally {
          if (!addressesRestored) {
            await migration.up(runner);
          }
          if (dependentsRolledBack) {
            await ordersMigration.up(runner);
            await subscriptionsMigration.up(runner);
            await paymentsMigration.up(runner);
            await reviewsMigration.up(runner);
            await reminderLinkMigration.up(runner);
          } else if (reminderLinkRolledBack) {
            await reminderLinkMigration.up(runner);
          }
          await runner.release();
        }
      },
    );
  }, 120_000);
});
