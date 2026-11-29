import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as calculator from './delivery-availability.calculator.js';
import { DeliveryAvailabilityService } from './delivery-availability.service.js';
import { AvailabilityWindowTooLargeError } from './delivery-availability.window.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { DeliverySetting } from './entities/delivery-setting.entity.js';

describe('DeliveryAvailabilityService', () => {
  let service: DeliveryAvailabilityService;
  let periodsRepo: { find: ReturnType<typeof vi.fn> };
  let settingsRepo: { findOne: ReturnType<typeof vi.fn> };
  let computeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    periodsRepo = { find: vi.fn() };
    settingsRepo = { findOne: vi.fn() };
    computeSpy = vi.spyOn(calculator, 'computeDeliveryAvailability');

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DeliveryAvailabilityService,
        {
          provide: getRepositoryToken(DeliveryPeriod),
          useValue: periodsRepo,
        },
        {
          provide: getRepositoryToken(DeliverySetting),
          useValue: settingsRepo,
        },
      ],
    }).compile();

    service = module.get(DeliveryAvailabilityService);
  });

  afterEach(() => {
    computeSpy.mockRestore();
    vi.useRealTimers();
  });

  it('loads periods ordered by id ascending and uses the singleton preparation hours', async () => {
    vi.setSystemTime(new Date('2026-06-15T08:00:00.000Z'));
    settingsRepo.findOne.mockResolvedValue(
      Object.assign(new DeliverySetting(), {
        id: 1,
        minPreparationHours: 4,
      }),
    );
    periodsRepo.find.mockResolvedValue([
      Object.assign(new DeliveryPeriod(), {
        id: 2,
        name: 'ظهر',
        startTime: '13:00:00',
        endTime: '16:00:00',
      }),
      Object.assign(new DeliveryPeriod(), {
        id: 1,
        name: 'صباح',
        startTime: '10:00:00',
        endTime: '13:00:00',
      }),
    ]);
    computeSpy.mockReturnValue({
      min_date: '2026-06-15',
      earliest: null,
      dates: [],
    });

    await service.getAvailability({ date_from: '2026-06-01' });

    expect(periodsRepo.find).toHaveBeenCalledWith({ order: { id: 'ASC' } });
    expect(settingsRepo.findOne).toHaveBeenCalledWith({ where: { id: 1 } });
    expect(computeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        minPreparationHours: 4,
        maxLeadTimeDays: 0,
        dateFrom: '2026-06-01',
        periods: [
          expect.objectContaining({ id: 2 }),
          expect.objectContaining({ id: 1 }),
        ],
      }),
    );
  });

  it('ignores product_ids for lead time and always passes maxLeadTimeDays 0', async () => {
    vi.setSystemTime(new Date('2026-06-15T08:00:00.000Z'));
    settingsRepo.findOne.mockResolvedValue(
      Object.assign(new DeliverySetting(), { id: 1, minPreparationHours: 4 }),
    );
    periodsRepo.find.mockResolvedValue([]);
    computeSpy.mockReturnValue({
      min_date: '2026-06-15',
      earliest: null,
      dates: [],
    });

    await service.getAvailability({ product_ids: ['99', '100'] });

    expect(computeSpy).toHaveBeenCalledWith(
      expect.objectContaining({ maxLeadTimeDays: 0 }),
    );
  });

  it('throws NOT_FOUND when the delivery setting singleton is missing', async () => {
    settingsRepo.findOne.mockResolvedValue(null);
    periodsRepo.find.mockResolvedValue([]);

    await expect(service.getAvailability({})).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(computeSpy).not.toHaveBeenCalled();
  });

  it('maps a window that is too large to 422 VALIDATION_ERROR', async () => {
    settingsRepo.findOne.mockResolvedValue(
      Object.assign(new DeliverySetting(), { id: 1, minPreparationHours: 4 }),
    );
    periodsRepo.find.mockResolvedValue([]);
    computeSpy.mockImplementation(() => {
      throw new AvailabilityWindowTooLargeError(61);
    });

    await expect(
      service.getAvailability({
        date_from: '2026-01-01',
        date_to: '2026-03-02',
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('returns calculator output with mapped period times and string ids', async () => {
    vi.setSystemTime(new Date('2026-06-16T08:00:00.000Z'));
    settingsRepo.findOne.mockResolvedValue(
      Object.assign(new DeliverySetting(), { id: 1, minPreparationHours: 0 }),
    );
    periodsRepo.find.mockResolvedValue([
      Object.assign(new DeliveryPeriod(), {
        id: 1,
        name: 'صباح',
        startTime: '10:00:00',
        endTime: '13:00:00',
      }),
    ]);
    computeSpy.mockRestore();
    const result = await service.getAvailability({
      date_from: '2026-06-17',
      date_to: '2026-06-17',
    });

    expect(result.min_date).toBe('2026-06-16');
    expect(result.dates[0]).toEqual({
      date: '2026-06-17',
      periods: [
        {
          id: '1',
          name: 'صباح',
          start_time: '10:00',
          end_time: '13:00',
        },
      ],
    });
    expect(result.earliest).toEqual({
      date: '2026-06-17',
      delivery_period: {
        id: '1',
        name: 'صباح',
        start_time: '10:00',
        end_time: '13:00',
      },
    });
  });
});