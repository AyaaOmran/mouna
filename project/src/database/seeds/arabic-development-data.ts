import type { EntityManager } from 'typeorm';

type IdRow = { id: number };

async function findOrInsert(
  manager: EntityManager,
  selectSql: string,
  selectParameters: unknown[],
  insertSql: string,
  insertParameters: unknown[],
): Promise<number> {
  const rows = await manager.query(selectSql, selectParameters) as IdRow[];
  if (rows.length > 1) throw new Error('Ambiguous development seed identity');
  if (rows.length === 1) return rows[0]!.id;
  const inserted = await manager.query(insertSql, insertParameters) as IdRow[];
  return inserted[0]!.id;
}

/** Inserts marked Arabic sample catalog data without changing existing rows. */
export async function seedArabicDevelopmentData(manager: EntityManager): Promise<void> {
  await manager.query('SELECT pg_advisory_xact_lock($1)', [823067201]);
  const categories = await manager.query(
    `SELECT id, name, allows_shipping, system_key FROM categories
     WHERE system_key = 'cooked_food' OR name IN ($1, $2)`,
    ['مونة', 'صناديق'],
  ) as Array<{ id: number; name: string; allows_shipping: boolean; system_key: string | null }>;
  const pantry = categories.find((category) => category.name === 'مونة');
  const boxesCategory = categories.find((category) => category.name === 'صناديق');
  const cooked = categories.find((category) => category.system_key === 'cooked_food');
  if (!pantry || !boxesCategory || !cooked) {
    throw new Error('Seed the three reference categories before the development seed');
  }

  const grandmaName = 'تجريبي - الجدة أمينة';
  const grandmaId = await findOrInsert(manager,
    'SELECT id FROM grandmas WHERE name = $1', [grandmaName],
    `INSERT INTO grandmas (name, story, bio, status, is_grandma_of_month)
     VALUES ($1, $2, $3, 'active', false) RETURNING id`,
    [grandmaName, 'تحضّر أمينة المونة السورية بوصفات عائلية متوارثة.', 'مأكولات ومونة منزلية محضّرة بعناية.'],
  );
  const seasonName = 'تجريبي - موسم المونة';
  const seasonId = await findOrInsert(manager,
    'SELECT id FROM seasons WHERE name = $1', [seasonName],
    `INSERT INTO seasons (name, start_date, end_date) VALUES ($1, '2026-01-01', '2035-12-31') RETURNING id`,
    [seasonName],
  );
  const recipeTitle = 'تجريبي - طريقة تحضير المكدوس';
  await findOrInsert(manager,
    'SELECT id FROM recipes WHERE grandma_id = $1 AND title = $2', [grandmaId, recipeTitle],
    'INSERT INTO recipes (grandma_id, title, content) VALUES ($1, $2, $3) RETURNING id',
    [grandmaId, recipeTitle, 'باذنجان محشو بالجوز والفليفلة ومحفوظ بزيت الزيتون.'],
  );

  const insertProduct = async (name: string, categoryId: number, price: string, shipping: boolean) =>
    findOrInsert(manager,
      'SELECT id FROM products WHERE name = $1 AND grandma_id = $2', [name, grandmaId],
      `INSERT INTO products
       (grandma_id, category_id, season_id, name, description, price, sale_unit, storage_method,
        status, fulfillment_type, stock, allow_scheduling, channel_regular, channel_shipping, channel_event)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', 'ready', 20, false, true, $9, false)
       RETURNING id`,
      [grandmaId, categoryId, seasonId, name, 'منتج تجريبي من المونة المنزلية.', price, 'مرطبان', 'يحفظ في مكان بارد وجاف.', shipping],
    );
  const makdousId = await insertProduct('تجريبي - مكدوس بلدي', pantry.id, '45000.00', pantry.allows_shipping);
  const jamId = await insertProduct('تجريبي - مربى المشمش', pantry.id, '30000.00', pantry.allows_shipping);
  await insertProduct('تجريبي - كبة منزلية', cooked.id, '55000.00', false);
  const boxId = await insertProduct('تجريبي - صندوق المونة', boxesCategory.id, '80000.00', boxesCategory.allows_shipping && pantry.allows_shipping);
  await manager.query('INSERT INTO boxes (product_id) VALUES ($1) ON CONFLICT (product_id) DO NOTHING', [boxId]);
  for (const productId of [makdousId, jamId]) {
    await manager.query(
      `INSERT INTO box_items (box_id, product_id, quantity)
       SELECT $1, $2, 1 WHERE NOT EXISTS
       (SELECT 1 FROM box_items WHERE box_id = $1 AND product_id = $2)`,
      [boxId, productId],
    );
  }
  const planName = 'تجريبي - اشتراك المونة الأسبوعي';
  await findOrInsert(manager,
    'SELECT id FROM subscription_plans WHERE name = $1 AND grandma_id = $2', [planName, grandmaId],
    `INSERT INTO subscription_plans
     (grandma_id, season_id, box_id, plan_type, name, price, duration_days, deliveries_count, availability_status)
     VALUES ($1, $2, $3, 'weekly', $4, $5, 28, 4, 'active') RETURNING id`,
    [grandmaId, seasonId, boxId, planName, '300000.00'],
  );
}
