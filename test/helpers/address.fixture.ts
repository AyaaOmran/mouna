import type { DataSource, EntityManager } from 'typeorm';

import { Address } from '../../project/src/modules/identity/entities/address.entity.js';
import type { DeliveryZone } from '../../project/src/modules/delivery/entities/delivery-zone.entity.js';

type Db = DataSource | EntityManager;

export async function createTestAddress(
  db: Db,
  input: {
    user_id: number;
    zone: DeliveryZone;
    city?: string;
    street: string;
    phone: string;
    access_details?: string | null;
    is_default?: boolean;
    deleted_at?: Date | null;
  },
): Promise<Address> {
  const repo = db.getRepository(Address);
  return repo.save(
    repo.create({
      user_id: input.user_id,
      delivery_zone_id: input.zone.id,
      city_id: input.zone.cityId,
      city: input.city ?? 'دمشق',
      street: input.street,
      access_details: input.access_details ?? null,
      phone: input.phone,
      is_default: input.is_default ?? false,
      deleted_at: input.deleted_at ?? null,
    }),
  );
}
