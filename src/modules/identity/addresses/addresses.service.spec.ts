import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AddressesService } from './addresses.service.js';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('AddressesService', () => {
  let service: AddressesService;
  let dataSource: { getRepository: ReturnType<typeof vi.fn>; transaction: ReturnType<typeof vi.fn> };

  const validInput = {
    delivery_zone_id: 3,
    city_id: 1,
    street: 'الشارع',
    phone: '+963900000000',
    is_default: false,
  };

  beforeEach(async () => {
    dataSource = { getRepository: vi.fn(), transaction: vi.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [AddressesService, { provide: DataSource, useValue: dataSource }],
    }).compile();
    service = module.get<AddressesService>(AddressesService);
  });

  it('creates at the limit and rejects the sixth active address', async () => {
    const userRepo = { findOne: vi.fn().mockResolvedValue({ id: 7 }) };
    const cityRepo = { findOne: vi.fn().mockResolvedValue({ id: 1, name: 'دمشق', isActive: true }) };
    const zoneRepo = { findOne: vi.fn().mockResolvedValue({ id: 3, isActive: true, cityId: 1 }) };
    const addressRepo = {
      count: vi.fn()
        .mockResolvedValueOnce(4)
        .mockResolvedValueOnce(5),
      update: vi.fn(),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => ({
        ...value,
        id: 10,
        created_at: new Date(),
        updated_at: new Date(),
        delivery_zone: { id: 3, name: 'دمشق', fee: '500.00', isActive: true, cityId: 1 },
      })),
      findOneOrFail: vi.fn(async () => ({
        id: 10,
        delivery_zone_id: 3,
        city_id: 1,
        city: 'دمشق',
        street: 'الشارع',
        access_details: null,
        phone: '+963900000000',
        is_default: false,
        created_at: new Date(),
        updated_at: new Date(),
        delivery_zone: { id: 3, name: 'دمشق', fee: '500.00', isActive: true, cityId: 1 },
      })),
    };
    dataSource.transaction.mockImplementation(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return userRepo;
        if (entity.name === 'City') return cityRepo;
        if (entity.name === 'DeliveryZone') return zoneRepo;
        return addressRepo;
      }),
    }));

    await expect(service.create(7, validInput))
      .resolves.toMatchObject({
        id: '10',
        delivery_zone_id: '3',
        city_id: '1',
        city: 'دمشق',
        delivery_zone: { id: '3', city_id: '1' },
      });

    await expect(service.create(7, { ...validInput, street: 'السادس' }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects inactive zones', async () => {
    dataSource.transaction.mockImplementation(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return { findOne: vi.fn().mockResolvedValue({ id: 7 }) };
        if (entity.name === 'City') {
          return { findOne: vi.fn().mockResolvedValue({ id: 1, name: 'دمشق', isActive: true }) };
        }
        if (entity.name === 'DeliveryZone') {
          return { findOne: vi.fn().mockResolvedValue({ id: 3, isActive: false, cityId: 1 }) };
        }
        return { count: vi.fn(), update: vi.fn(), create: vi.fn(), save: vi.fn() };
      }),
    }));

    await expect(service.create(7, validInput)).rejects.toMatchObject({
      response: { code: 'ZONE_NOT_FOUND' },
    });
  });

  it('rejects unknown or inactive cities', async () => {
    dataSource.transaction.mockImplementation(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return { findOne: vi.fn().mockResolvedValue({ id: 7 }) };
        if (entity.name === 'City') {
          return { findOne: vi.fn().mockResolvedValue({ id: 1, name: 'دمشق', isActive: false }) };
        }
        return { findOne: vi.fn(), count: vi.fn(), update: vi.fn(), create: vi.fn(), save: vi.fn() };
      }),
    }));

    await expect(service.create(7, validInput)).rejects.toMatchObject({
      response: { code: 'CITY_NOT_FOUND' },
    });
  });

  it('rejects a zone that belongs to another city', async () => {
    dataSource.transaction.mockImplementation(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return { findOne: vi.fn().mockResolvedValue({ id: 7 }) };
        if (entity.name === 'City') {
          return { findOne: vi.fn().mockResolvedValue({ id: 1, name: 'دمشق', isActive: true }) };
        }
        if (entity.name === 'DeliveryZone') {
          return { findOne: vi.fn().mockResolvedValue({ id: 3, isActive: true, cityId: 2 }) };
        }
        return { count: vi.fn(), update: vi.fn(), create: vi.fn(), save: vi.fn() };
      }),
    }));

    await expect(service.create(7, validInput)).rejects.toMatchObject({
      response: { code: 'ZONE_CITY_MISMATCH' },
    });
  });

  it('updates when city_id and zone match, and rejects mismatched zone-only changes', async () => {
    const cityRepo = {
      findOne: vi.fn()
        .mockResolvedValueOnce({ id: 2, name: 'حلب', isActive: true })
        .mockResolvedValueOnce({ id: 1, name: 'دمشق', isActive: true }),
    };
    const zoneRepo = {
      findOne: vi.fn()
        .mockResolvedValueOnce({ id: 9, isActive: true, cityId: 2 })
        .mockResolvedValueOnce({ id: 9, isActive: true, cityId: 2 }),
    };
    const existing = {
      id: 10,
      user_id: 7,
      delivery_zone_id: 3,
      city_id: 1,
      city: 'دمشق',
      street: 'قديم',
      access_details: null,
      phone: '+963900000000',
      is_default: false,
      deleted_at: null,
      delivery_zone: { id: 3, name: 'دمشق', fee: '500.00', isActive: true, cityId: 1 },
    };
    const addressRepo = {
      findOne: vi.fn().mockResolvedValue(existing),
      update: vi.fn(),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
      findOneOrFail: vi.fn(async () => ({
        ...existing,
        delivery_zone_id: 9,
        city_id: 2,
        city: 'حلب',
        street: 'جديد',
        delivery_zone: { id: 9, name: 'حلب', fee: '150.00', isActive: true, cityId: 2 },
      })),
    };

    dataSource.transaction.mockImplementation(async (callback: (manager: unknown) => unknown) => callback({
      getRepository: vi.fn((entity) => {
        if (entity.name === 'User') return { findOne: vi.fn().mockResolvedValue({ id: 7 }) };
        if (entity.name === 'City') return cityRepo;
        if (entity.name === 'DeliveryZone') return zoneRepo;
        return addressRepo;
      }),
      query: vi.fn().mockResolvedValue([{ referenced: false }]),
    }));

    await expect(service.update(7, 10, {
      delivery_zone_id: 9,
      city_id: 2,
      street: 'جديد',
      phone: '+963900000000',
    })).resolves.toMatchObject({ city_id: '2', city: 'حلب', delivery_zone_id: '9' });

    await expect(service.update(7, 10, {
      delivery_zone_id: 9,
      city_id: 1,
      street: 'جديد',
      phone: '+963900000000',
    })).rejects.toMatchObject({ response: { code: 'ZONE_CITY_MISMATCH' } });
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
        city_id: 1,
        delivery_zone: { id: 3, name: 'دمشق', fee: '500.00', isActive: true, cityId: 1 },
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
    expect(result[0].city_id).toBe('1');
    expect(typeof result[0].id).toBe('string');
    expect(typeof result[0].delivery_zone_id).toBe('string');
    expect(typeof result[0].city_id).toBe('string');
    expect(result[0].delivery_zone).toMatchObject({ id: '3', is_active: true, city_id: '1' });
    expect(typeof result[0].delivery_zone?.id).toBe('string');
  });
});
