import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IsNull } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Address } from '../entities/address.entity.js';
import { AddressesService } from './addresses.service.js';

describe('AddressesService', () => {
  let service: AddressesService;
  let findOne: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    findOne = vi.fn();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AddressesService,
        {
          provide: getRepositoryToken(Address),
          useValue: { findOne },
        },
      ],
    }).compile();

    service = module.get(AddressesService);
  });

  it('returns an active address owned by the customer', async () => {
    const address = Object.assign(new Address(), {
      id: 3,
      user_id: 9,
      delivery_zone_id: 2,
      deleted_at: null,
    });
    findOne.mockResolvedValue(address);

    await expect(service.findActiveForCustomer(9, 3)).resolves.toBe(address);
    expect(findOne).toHaveBeenCalledWith({
      where: {
        id: 3,
        user_id: 9,
        deleted_at: IsNull(),
      },
    });
  });

  it('rejects an address belonging to another customer', async () => {
    findOne.mockResolvedValue(null);

    await expect(service.findActiveForCustomer(9, 4)).rejects.toMatchObject({
      status: 404,
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
  });

  it('rejects a soft-deleted address', async () => {
    findOne.mockResolvedValue(null);

    await expect(service.findActiveForCustomer(9, 5)).rejects.toMatchObject({
      status: 404,
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
  });

  it('rejects a missing address', async () => {
    findOne.mockResolvedValue(null);

    await expect(service.findActiveForCustomer(9, 404)).rejects.toMatchObject({
      status: 404,
      response: { code: 'NOT_FOUND', message: 'العنصر غير موجود' },
    });
  });
});