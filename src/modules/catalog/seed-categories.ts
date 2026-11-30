import type { EntityManager } from 'typeorm';

/** Insert the initial categories without overwriting later admin changes. */
export async function seedCategories(manager: EntityManager): Promise<void> {
  await manager.query(
    `INSERT INTO categories (name, status, allows_shipping)
     VALUES ($1, 'active', false), ($2, 'active', true), ($3, 'active', true)
     ON CONFLICT (name) DO NOTHING`,
    ['طبخات', 'مونة', 'صناديق'],
  );
}
