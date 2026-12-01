import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Address } from '../entities/address.entity.js';

@Injectable()
export class AddressesService {
  constructor(
    @InjectRepository(Address)
    private readonly addresses: Repository<Address>,
  ) {}

  /**
   * Loads one active address owned by the customer, for checkout selection.
   * Missing, foreign, or soft-deleted rows are unavailable (404).
   */
  async findActiveForCustomer(
    customerId: number,
    addressId: number,
  ): Promise<Address> {
    const address = await this.addresses.findOne({
      where: {
        id: addressId,
        user_id: customerId,
        deleted_at: IsNull(),
      },
    });
    if (!address) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'العنصر غير موجود',
      });
    }
    return address;
  }
}