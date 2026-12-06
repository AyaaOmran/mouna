import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { Category } from '../project/src/modules/catalog/entities/category.entity.js';
import { CategoryService } from '../project/src/modules/catalog/category.service.js';
import { Season } from '../project/src/modules/catalog/entities/season.entity.js';
import { SeasonService } from '../project/src/modules/catalog/season.service.js';
import { ActivityLog } from '../project/src/modules/identity/entities/activity-log.entity.js';
import { User, UserRole, UserStatus } from '../project/src/modules/identity/entities/user.entity.js';
import { ActivityLogService } from '../project/src/modules/identity/activity-log.service.js';

const configured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test')) && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !configured) throw new Error('A configured test database is required');

(configured ? describe : describe.skip)('Category activity logging with PostgreSQL', () => {
  let db: DataSource;
  let actor: User;
  let service: CategoryService;
  const suffix = `${Date.now()}-${process.pid}`;
  const activity = new ActivityLogService();

  beforeAll(async () => {
    db = new DataSource({ ...createDataSourceOptions(), entities: [User, ActivityLog, Category, Season] });
    await db.initialize();
    actor = await db.getRepository(User).save({ first_name: 'اختبار', last_name: 'اختبار', phone: `${Date.now()}${process.pid}`.slice(-20), password_hash: 'test', role: UserRole.ADMIN, status: UserStatus.ACTIVE });
    service = new CategoryService(db.getRepository(Category), db);
  });

  afterAll(async () => {
    if (!db?.isInitialized) return;
    if (actor) await db.getRepository(ActivityLog).delete({ user_id: actor.id });
    await db.getRepository(Category).delete({ name: `activity-${suffix}` });
    await db.getRepository(Category).delete({ name: `rollback-${suffix}` });
    await db.getRepository(Season).delete({ name: `rollback-${suffix}` });
    if (actor) await db.getRepository(User).delete(actor.id);
    await db.destroy();
  });

  it('rolls back a season and its audit row when the transaction fails after logging', async () => {
    const seasons = new SeasonService(db.getRepository(Season), db);
    const input = { name: `rollback-${suffix}`, start_date: '2026-12-01', end_date: '2026-12-31' };
    await expect(seasons.create(input, async (manager, saved) => {
      await activity.record(manager, actor.id, 'season.create', 'season', saved.id);
      throw new Error('forced rollback');
    })).rejects.toThrow('forced rollback');
    expect(await db.getRepository(Season).existsBy({ name: input.name })).toBe(false);
    expect(await db.getRepository(ActivityLog).existsBy({ user_id: actor.id, action: 'season.create' })).toBe(false);
  });

  it('commits the mutation and log together and rolls back when the log fails', async () => {
    const input = { name: `activity-${suffix}`, status: 'active' as const, allows_shipping: true };
    const category = await service.create(input, (manager, saved) => activity.record(manager, actor.id, 'category.create', 'category', saved.id));
    expect(await db.getRepository(ActivityLog).findOneBy({ user_id: actor.id, entity_id: category.id })).toMatchObject({ action: 'category.create', entity_type: 'category' });
    const rollbackInput = { ...input, name: `rollback-${suffix}` };
    await expect(service.create(rollbackInput, (manager, saved) => activity.record(manager, 2147483647, 'category.create', 'category', saved.id))).rejects.toThrow();
    expect(await db.getRepository(Category).existsBy({ name: rollbackInput.name })).toBe(false);
  });
});
