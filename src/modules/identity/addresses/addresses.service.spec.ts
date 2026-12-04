import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AddressesService } from './addresses.service.js';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('AddressesService', () => {
  let service: AddressesService;
  let dataSource: { getRepository: ReturnType<typeof vi.fn>; transaction: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { getRepository: vi.fn(), transaction: vi.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [AddressesService, { provide: DataSource, useValue: dataSource }],
    }).compile();
    service = module.get<AddressesService>(AddressesService);
  });

  it('creates at the limit and rejects the sixth active address', async () => {
    const userRepo = { findOne: vi.fn().mockResolvedValue({ id: 7 }) };
    const zoneRepo = { findOne: vi.fn().mockResolvedValue({ id: 3, isActive: true }) };
    const addressRepo = {
      count: vi.fn()
        .mockResolvedValueOnce(4)
        .mockResolvedValueOnce(5),
      update: vi.fn(),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => ({ ...value, id: 10, created_at: new Date(), updated_at: new Date(), delivery_zone: { id: 3, name: 'دمشق', fee: '500.00', isActive: true } })),
      findOneOrFail: vi.fn(async () => ({ id: 10, delivery_zone_id: 3, city: 'دمشق', street: 'الشارع', access_details: null, phone: '+963900000000', is_default: false, created_at: new Date(), updated_at: new Date(), delivery_zone: { id: 3, name: 'دمشق', fee: '500.00', isActive: true } })),
    };
    dataSource.transaction.mockImplementation(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return userRepo;
        if (entity.name === 'DeliveryZone') return zoneRepo;
        return addressRepo;
      }),
    }));

    await expect(service.create(7, { delivery_zone_id: 3, city: 'دمشق', street: 'الشارع', phone: '+963900000000', is_default: false }))
      .resolves.toMatchObject({
        id: '10',
        delivery_zone_id: '3',
        delivery_zone: { id: '3' },
      });

    await expect(service.create(7, { delivery_zone_id: 3, city: 'دمشق', street: 'السادس', phone: '+963900000000', is_default: false }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects inactive zones', async () => {
    dataSource.transaction.mockImplementation(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return { findOne: vi.fn().mockResolvedValue({ id: 7 }) };
        if (entity.name === 'DeliveryZone') return { findOne: vi.fn().mockResolvedValue({ id: 3, isActive: false }) };
        return { count: vi.fn(), update: vi.fn(), create: vi.fn(), save: vi.fn() };
      }),
    }));

    await expect(service.create(7, { delivery_zone_id: 3, city: 'دمشق', street: 'الشارع', phone: '+963900000000' }))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('does not expose another customer address', async () => {
    dataSource.getRepository.mockReturnValue({
      findOne: vi.fn().mockResolvedValue(null),
    });

    await expect(service.get(7, 99)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lists only active rows with delivery zones', async () => {
    dataSource.getRepository.mockReturnValue({
      find: vi.fn().mockResolvedValue([{
        id: 1,
        user_id: 7,
        delivery_zone_id: 3,
        delivery_zone: { id: 3, name: 'دمشق', fee: '500.00', isActive: true },
        city: 'دمشق', street: 'الشارع', access_details: null,
        phone: '+963900000000', is_default: true,
        created_at: new Date(), updated_at: new Date(), deleted_at: null,
      }]),
    });

    const result = await service.list(7);
    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty('user_id');
    expect(result[0].id).toBe('1');
    expect(result[0].delivery_zone_id).toBe('3');
    expect(typeof result[0].id).toBe('string');
    expect(typeof result[0].delivery_zone_id).toBe('string');
    expect(result[0].delivery_zone).toMatchObject({ id: '3', is_active: true });
    expect(typeof result[0].delivery_zone?.id).toBe('string');
  });
});
