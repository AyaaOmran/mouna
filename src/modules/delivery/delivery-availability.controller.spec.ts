import { Test, TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DeliveryAvailabilityController } from './delivery-availability.controller.js';
import { DeliveryAvailabilityService } from './delivery-availability.service.js';

describe('DeliveryAvailabilityController', () => {
  let controller: DeliveryAvailabilityController;
  const getAvailability = vi.fn();

  beforeEach(async () => {
    getAvailability.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DeliveryAvailabilityController],
      providers: [
        {
          provide: DeliveryAvailabilityService,
          useValue: { getAvailability },
        },
      ],
    }).compile();

    controller = module.get(DeliveryAvailabilityController);
  });

  it('delegates to the service without requiring authentication wiring', () => {
    getAvailability.mockResolvedValue({
      min_date: '2026-06-15',
      earliest: null,
      dates: [],
    });

    void controller.getDeliveryAvailability({
      date_to: '2026-06-20',
    });

    expect(getAvailability).toHaveBeenCalledWith({
      date_to: '2026-06-20',
    });
  });
});