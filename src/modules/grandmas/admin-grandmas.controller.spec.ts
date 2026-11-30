import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { AdminGrandmasController } from './admin-grandmas.controller.js';
import type { GrandmasService } from './grandmas.service.js';

describe('AdminGrandmasController', () => {
  it('passes the request and transaction manager to the audit writer', async () => {
    const grandma = { id: 1, name: 'جدة', status: 'active' };
    const manager = {};
    const request = {} as Request;
    const record = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn(async (_input, audit) => { await audit(manager, grandma); return grandma; });
    const controller = new AdminGrandmasController({ create } as unknown as GrandmasService, { record });
    expect(await controller.create({ name: 'جدة', status: 'active' }, request)).toMatchObject(grandma);
    expect(record).toHaveBeenCalledWith(manager, request, grandma);
  });

  it('returns the documented status after deleting a recipe', () => {
    const method = Object.getOwnPropertyDescriptor(AdminGrandmasController.prototype, 'deleteRecipe')?.value as object;
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, method)).toBe(204);
  });

  it.todo('registers only after the permission guard is available [PENDING-G1]');
  it.todo('enforces the status-change permission [PENDING-G1]');
  it.todo('uses the real audit writer [PENDING-G2]');
});
