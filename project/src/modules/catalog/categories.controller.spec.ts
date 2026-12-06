import { describe, expect, it, vi } from 'vitest';
import { CategoriesController } from './categories.controller.js';
import type { CategoryService } from './category.service.js';

describe('CategoriesController', () => {
  it('maps categories to the public contract without exposing internal fields', async () => {
    const category = {
      id: 1,
      name: 'مونة',
      status: 'active',
      allows_shipping: true,
      created_at: new Date('2026-01-01T00:00:00Z'),
      updated_at: new Date('2026-01-02T00:00:00Z'),
    };
    const service = { listPublic: vi.fn().mockResolvedValue([category]) };
    const controller = new CategoriesController(service as unknown as CategoryService);

    await expect(controller.list()).resolves.toEqual([{
      id: String(category.id),
      name: category.name,
      status: category.status,
      created_at: category.created_at,
      updated_at: category.updated_at,
    }]);
    const [mapped] = await controller.list();
    expect(typeof mapped.id).toBe('string');
  });

});
