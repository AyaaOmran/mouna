import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DeliveryReferenceService } from './delivery-reference.service.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';

describe('DeliveryReferenceService', () => {
  let service: DeliveryReferenceService;
  let zonesRepo: { find: ReturnType<typeof vi.fn> };
  let countriesRepo: { find: ReturnType<typeof vi.fn> };
  let periodsRepo: { findOne: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    zonesRepo = { find: vi.fn() };
    countriesRepo = { find: vi.fn() };
    periodsRepo = { findOne: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeliveryReferenceService,
        {
          provide: getRepositoryToken(DeliveryZone),
          useValue: zonesRepo,
        },
        {
          provide: getRepositoryToken(ShippingCountry),
          useValue: countriesRepo,
        },
        {
          provide: getRepositoryToken(DeliveryPeriod),
          useValue: periodsRepo,
        },
      ],
    }).compile();

    service = module.get(DeliveryReferenceService);
  });

  it('lists only active delivery zones ordered by id ascending', async () => {
    zonesRepo.find.mockResolvedValue([
      Object.assign(new DeliveryZone(), {
        id: 1,
        name: 'أ',
        fee: '100.00',
        isActive: true,
      }),
      Object.assign(new DeliveryZone(), {
        id: 2,
        name: 'ب',
        fee: '200.50',
        isActive: true,
      }),
    ]);

    const result = await service.listActiveDeliveryZones();

    expect(zonesRepo.find).toHaveBeenCalledWith({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      { id: '1', name: 'أ', fee: 100, is_active: true },
      { id: '2', name: 'ب', fee: 200.5, is_active: true },
    ]);
    expect(result[0]).not.toHaveProperty('createdAt');
    expect(result[0]).not.toHaveProperty('isActive');
  });

  it('lists only active shipping countries ordered by id ascending', async () => {
    countriesRepo.find.mockResolvedValue([
      Object.assign(new ShippingCountry(), {
        id: 4,
        name: 'الأردن',
        fee: '3000.00',
        isActive: true,
      }),
    ]);

    const result = await service.listActiveShippingCountries();

    expect(countriesRepo.find).toHaveBeenCalledWith({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      { id: '4', name: 'الأردن', fee: 3000, is_active: true },
    ]);
  });
});