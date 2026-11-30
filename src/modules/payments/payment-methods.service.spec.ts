import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaymentMethod } from './entities/payment-method.entity.js';
import { PaymentMethodType } from './enums/payment-method-type.enum.js';
import { PaymentMethodsService } from './payment-methods.service.js';

describe('PaymentMethodsService', () => {
  let service: PaymentMethodsService;
  let paymentMethodsRepo: { find: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    paymentMethodsRepo = { find: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentMethodsService,
        {
          provide: getRepositoryToken(PaymentMethod),
          useValue: paymentMethodsRepo,
        },
      ],
    }).compile();

    service = module.get(PaymentMethodsService);
  });

  it('lists only active payment methods ordered by id ascending', async () => {
    paymentMethodsRepo.find.mockResolvedValue([
      Object.assign(new PaymentMethod(), {
        id: 1,
        name: 'الدفع نقداً عند الاستلام',
        type: PaymentMethodType.CashOnDelivery,
        isActive: true,
      }),
      Object.assign(new PaymentMethod(), {
        id: 2,
        name: 'الدفع الإلكتروني',
        type: PaymentMethodType.Electronic,
        isActive: true,
      }),
    ]);

    const result = await service.listActivePaymentMethods();

    expect(paymentMethodsRepo.find).toHaveBeenCalledWith({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    expect(result).toEqual([
      {
        id: '1',
        name: 'الدفع نقداً عند الاستلام',
        type: 'cash_on_delivery',
        is_active: true,
      },
      {
        id: '2',
        name: 'الدفع الإلكتروني',
        type: 'electronic',
        is_active: true,
      },
    ]);
    expect(result[0]).not.toHaveProperty('isActive');
  });
});