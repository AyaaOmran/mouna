import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

describe('CustomersController', () => {
  let controller: CustomersController;
  let service: { list: ReturnType<typeof vi.fn>; detail: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = { list: vi.fn(), detail: vi.fn() };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [{ provide: CustomersService, useValue: service }],
    }).compile();

    controller = module.get<CustomersController>(CustomersController);
  });

  it('is defined and delegates list parameters', async () => {
    const query = { q: 'نور', page: 2, limit: 10 };
    service.list.mockResolvedValue({ data: [], meta: { page: 2, limit: 10, total: 0, total_pages: 0 } });

    await expect(controller.list(query)).resolves.toEqual(expect.objectContaining({ meta: expect.any(Object) }));
    expect(service.list).toHaveBeenCalledWith(query);
  });

  it('delegates detail with the authenticated actor', async () => {
    const request = { user: { id: 3, role: 'admin' } } as unknown as Request;
    service.detail.mockResolvedValue({ id: 7, addresses: [] });

    await controller.detail({ customerId: 7 }, request);

    expect(service.detail).toHaveBeenCalledWith(7, { id: 3, role: 'admin' });
  });
});
