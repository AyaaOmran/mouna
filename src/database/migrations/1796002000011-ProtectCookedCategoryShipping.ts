import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProtectCookedCategoryShipping1796002000011 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    const [{ category_count, cooked_count }] = await queryRunner.query(
      'SELECT count(*)::integer AS category_count, count(*) FILTER (WHERE name = $1)::integer AS cooked_count FROM categories',
      ['طبخات'],
    ) as Array<{ category_count: number; cooked_count: number }>;
    if (category_count > 0 && cooked_count !== 1) {
      throw new Error('Cooked-food category cannot be identified; resolve its identity before migration');
    }
    await queryRunner.query('ALTER TABLE categories ADD COLUMN system_key varchar(32)');
    await queryRunner.query(`
      UPDATE categories SET system_key = 'cooked_food', allows_shipping = false
      WHERE name = $1
    `, ['طبخات']);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_categories_system_key" ON categories (system_key) WHERE system_key IS NOT NULL');
    await queryRunner.query(`
      ALTER TABLE categories ADD CONSTRAINT "CHK_cooked_category_no_shipping"
      CHECK (system_key IS DISTINCT FROM 'cooked_food' OR allows_shipping = false)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE categories DROP CONSTRAINT "CHK_cooked_category_no_shipping"');
    await queryRunner.query('DROP INDEX "UQ_categories_system_key"');
    await queryRunner.query('ALTER TABLE categories DROP COLUMN system_key');
  }
}
