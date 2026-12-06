import { ValidationPipe } from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { CategoryService } from './category.service.js';
import { AdminCategoriesController } from './admin-categories.controller.js';
import { CategoryInputDto } from './dto/admin-categories.dto.js';

describe('AdminCategoriesController', () => {
  const row = { id: 1, name: 'مونة', status: 'hidden' as const, allows_shipping: true, created_at: new Date(), updated_at: new Date() };

  it('returns the admin shipping field', async () => {
    const service = { listAdmin: vi.fn().mockResolvedValue([row]) };
    const controller = new AdminCategoriesController(service as unknown as CategoryService, { record: vi.fn() });
    expect(await controller.list()).toEqual([{ ...row, id: String(row.id) }]);
    const [mapped] = await controller.list();
    expect(typeof mapped.id).toBe('string');
  });

  it('passes the actor request and transaction to the activity writer on create', async () => {
    const manager = {};
    const request = {} as Request;
    const record = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn(async (_input, audit) => { await audit(manager, row); return row; });
    const controller = new AdminCategoriesController({ create } as unknown as CategoryService, { record });
    const result = await controller.create({ name: row.name, status: row.status, allows_shipping: true }, request);
    expect(result).toEqual({ ...row, id: String(row.id) });
    expect(typeof result.id).toBe('string');
    expect(record).toHaveBeenCalledWith(manager, request, row);
  });

  it('validates that allows_shipping is a boolean without implicit string conversion', async () => {
    const pipe = new ValidationPipe({ transform: true, transformOptions: { enableImplicitConversion: true }, whitelist: true, forbidNonWhitelisted: true });
    const options = { type: 'body' as const, metatype: CategoryInputDto };
    await expect(pipe.transform({ name: 'مونة', status: 'active', allows_shipping: false }, options)).resolves.toMatchObject({ allows_shipping: false });
    await expect(pipe.transform({ name: 'مونة', status: 'active', allows_shipping: 'false' }, options)).rejects.toThrow();
    await expect(pipe.transform({ name: 'مونة', status: 'active' }, options)).rejects.toThrow();
  });

});
