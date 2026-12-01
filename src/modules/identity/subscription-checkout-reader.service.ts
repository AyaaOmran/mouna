import { Injectable } from '@nestjs/common';
import { IsNull, type EntityManager } from 'typeorm';
import { Address } from './entities/address.entity.js';
import { SystemSetting } from './entities/system-setting.entity.js';

@Injectable()
export class SubscriptionCheckoutReader {
  address(manager: EntityManager, customerId: number, addressId: number): Promise<Address | null> {
    return manager.getRepository(Address).findOne({
      where: { id: addressId, user_id: customerId, deleted_at: IsNull() },
      relations: { delivery_zone: true },
    });
  }

  async deadlineMinutes(manager: EntityManager): Promise<number | null> {
    const settings = await manager.getRepository(SystemSetting).findOneBy({ id: 1 });
    return settings?.payment_deadline_minutes ?? null;
  }
}
