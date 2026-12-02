import { Test, TestingModule } from '@nestjs/testing';
import { AddressesController } from './addresses.controller.js';
import { AddressesService } from './addresses.service.js';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('AddressesController', () => {
  let controller: AddressesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AddressesController],
      providers: [{ provide: AddressesService, useValue: {
        list: vi.fn(),
        get: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      } }],
    }).compile();

    controller = module.get<AddressesController>(AddressesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('uses request.user.id for customer address operations', async () => {
    const service = (controller as unknown as { addresses: {
      list: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn>;
    } }).addresses;
    await controller.list({ user: { id: 7 } } as never);
    await controller.get({ user: { id: 7 } } as never, 9);
    await controller.create({ user: { id: 7 } } as never, { delivery_zone_id: 3, city: 'دمشق', street: 'الشارع', phone: '+963900000000' });
    await controller.update({ user: { id: 7 } } as never, 9, { delivery_zone_id: 3, city: 'دمشق', street: 'الشارع', phone: '+963900000000' });
    await controller.delete({ user: { id: 7 } } as never, 9);

    expect(service.list).toHaveBeenCalledWith(7);
    expect(service.get).toHaveBeenCalledWith(7, 9);
    expect(service.create).toHaveBeenCalledWith(7, expect.objectContaining({ delivery_zone_id: 3 }));
    expect(service.update).toHaveBeenCalledWith(7, 9, expect.objectContaining({ delivery_zone_id: 3 }));
    expect(service.delete).toHaveBeenCalledWith(7, 9);
  });
});
