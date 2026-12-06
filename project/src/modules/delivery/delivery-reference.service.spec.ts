import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DeliveryReferenceService } from './delivery-reference.service.js';
import { City } from './entities/city.entity.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { DeliveryZone } from './entities/delivery-zone.entity.js';
import { ShippingCity } from './entities/shipping-city.entity.js';
import { ShippingCountry } from './entities/shipping-country.entity.js';

describe('DeliveryReferenceService', () => {
  let service: DeliveryReferenceService;
  let citiesRepo: { find: ReturnType<typeof vi.fn>; findOne: ReturnType<typeof vi.fn> };
  let zonesRepo: { find: ReturnType<typeof vi.fn> };
  let countriesRepo: { find: ReturnType<typeof vi.fn>; findOne: ReturnType<typeof vi.fn> };
  let shippingCitiesRepo: { find: ReturnType<typeof vi.fn>; findOne: ReturnType<typeof vi.fn> };
  let periodsRepo: { findOne: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    citiesRepo = { find: vi.fn(), findOne: vi.fn() };
    zonesRepo = { find: vi.fn() };
    countriesRepo = { find: vi.fn(), findOne: vi.fn() };
    shippingCitiesRepo = { find: vi.fn(), findOne: vi.fn() };
    periodsRepo = { findOne: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeliveryReferenceService,
        {
          provide: getRepositoryToken(City),
          useValue: citiesRepo,
        },
        {
          provide: getRepositoryToken(DeliveryZone),
          useValue: zonesRepo,
        },
        {
          provide: getRepositoryToken(ShippingCountry),
          useValue: countriesRepo,
        },
        {
          provide: getRepositoryToken(ShippingCity),
          useValue: shippingCitiesRepo,
        },
        {
          provide: getRepositoryToken(DeliveryPeriod),
          useValue: periodsRepo,
        },
      ],
    }).compile();

    service = module.get(DeliveryReferenceService);
  });

  it('lists only active cities ordered by id ascending', async () => {
    citiesRepo.find.mockResolvedValue([
      Object.assign(new City(), { id: 1, name: 'دمشق', isActive: true }),
      Object.assign(new City(), { id: 2, name: 'حلب', isActive: true }),
    ]);

    const result = await service.listActiveCities();

    expect(citiesRepo.find).toHaveBeenCalledWith({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      { id: '1', name: 'دمشق' },
      { id: '2', name: 'حلب' },
    ]);
  });

  it('lists only active delivery zones ordered by id ascending', async () => {
    zonesRepo.find.mockResolvedValue([
      Object.assign(new DeliveryZone(), {
        id: 1,
        name: 'أ',
        fee: '100.00',
        isActive: true,
        cityId: 1,
      }),
      Object.assign(new DeliveryZone(), {
        id: 2,
        name: 'ب',
        fee: '200.50',
        isActive: true,
        cityId: 1,
      }),
    ]);

    const result = await service.listActiveDeliveryZones();

    expect(zonesRepo.find).toHaveBeenCalledWith({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      { id: '1', name: 'أ', fee: 100, is_active: true, city_id: '1' },
      { id: '2', name: 'ب', fee: 200.5, is_active: true, city_id: '1' },
    ]);
    expect(result[0]).not.toHaveProperty('createdAt');
    expect(result[0]).not.toHaveProperty('isActive');
  });

  it('filters active zones by city_id when the city is active', async () => {
    citiesRepo.findOne.mockResolvedValue(
      Object.assign(new City(), { id: 5, name: 'حلب', isActive: true }),
    );
    zonesRepo.find.mockResolvedValue([
      Object.assign(new DeliveryZone(), {
        id: 10,
        name: 'حلب - وسط',
        fee: '150.00',
        isActive: true,
        cityId: 5,
      }),
    ]);

    const result = await service.listActiveDeliveryZones(5);

    expect(citiesRepo.findOne).toHaveBeenCalledWith({
      where: { id: 5, isActive: true },
    });
    expect(zonesRepo.find).toHaveBeenCalledWith({
      where: { isActive: true, cityId: 5 },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      {
        id: '10',
        name: 'حلب - وسط',
        fee: 150,
        is_active: true,
        city_id: '5',
      },
    ]);
  });

  it('returns an empty list when city_id is missing or inactive', async () => {
    citiesRepo.findOne.mockResolvedValue(null);

    const result = await service.listActiveDeliveryZones(99);

    expect(result).toEqual([]);
    expect(zonesRepo.find).not.toHaveBeenCalled();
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

  it('lists active shipping cities for an active country ordered by id ascending', async () => {
    countriesRepo.findOne.mockResolvedValue(
      Object.assign(new ShippingCountry(), {
        id: 1,
        name: 'لبنان',
        fee: '2250.00',
        isActive: true,
      }),
    );
    shippingCitiesRepo.find.mockResolvedValue([
      Object.assign(new ShippingCity(), {
        id: 2,
        name: 'بيروت',
        isActive: true,
        shippingCountryId: 1,
      }),
      Object.assign(new ShippingCity(), {
        id: 3,
        name: 'طرابلس',
        isActive: true,
        shippingCountryId: 1,
      }),
    ]);

    const result = await service.listActiveShippingCitiesForCountry(1);

    expect(countriesRepo.findOne).toHaveBeenCalledWith({
      where: { id: 1, isActive: true },
    });
    expect(shippingCitiesRepo.find).toHaveBeenCalledWith({
      where: { isActive: true, shippingCountryId: 1 },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      { id: '2', name: 'بيروت', shipping_country_id: '1' },
      { id: '3', name: 'طرابلس', shipping_country_id: '1' },
    ]);
  });

  it('throws SHIPPING_COUNTRY_NOT_FOUND when the country is missing or inactive', async () => {
    countriesRepo.findOne.mockResolvedValue(null);

    await expect(service.listActiveShippingCitiesForCountry(99)).rejects.toMatchObject({
      response: { code: 'SHIPPING_COUNTRY_NOT_FOUND' },
    });
    expect(shippingCitiesRepo.find).not.toHaveBeenCalled();
    await expect(
      service.listActiveShippingCitiesForCountry(99),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
