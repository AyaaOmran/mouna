import type { DataSource, EntityManager } from 'typeorm';

import { City } from '../../project/src/modules/delivery/entities/city.entity.js';
import { DeliveryZone } from '../../project/src/modules/delivery/entities/delivery-zone.entity.js';

type Db = DataSource | EntityManager;

export async function createTestCity(db: Db, name: string): Promise<City> {
  const repo = db.getRepository(City);
  return repo.save(repo.create({ name, isActive: true }));
}

export async function createTestDeliveryZone(
  db: Db,
  input: {
    name: string;
    fee?: string;
    isActive?: boolean;
    cityId?: number;
    cityName?: string;
  },
): Promise<DeliveryZone> {
  let cityId = input.cityId;
  if (cityId === undefined) {
    const city = await createTestCity(
      db,
      input.cityName ?? `city-for-${input.name}`.slice(0, 255),
    );
    cityId = city.id;
  }

  const repo = db.getRepository(DeliveryZone);
  return repo.save(
    repo.create({
      name: input.name,
      fee: input.fee ?? '5.00',
      isActive: input.isActive ?? true,
      cityId,
    }),
  );
}
