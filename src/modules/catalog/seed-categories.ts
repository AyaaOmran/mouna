import type { EntityManager } from 'typeorm';

/** Insert the initial categories without overwriting later admin changes. */
export async function seedCategories(manager: EntityManager): Promise<void> {
  await manager.query(
    `INSERT INTO categories (name, status, allows_shipping, system_key)
     SELECT $1, 'active', false, 'cooked_food'
     WHERE NOT EXISTS (SELECT 1 FROM categories WHERE system_key = 'cooked_food')
     ON CONFLICT DO NOTHING`,
    ['طبخات'],
  );
  await manager.query(
    `INSERT INTO categories (name, status, allows_shipping)
     VALUES ($1, 'active', true), ($2, 'active', true)
     ON CONFLICT (name) DO NOTHING`,
    ['مونة', 'صناديق'],
  );
}
