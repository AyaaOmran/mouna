import {
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  type Relation,
} from 'typeorm';

import { DeliveryZone } from './delivery-zone.entity.js';

@Entity('cities')
@Unique('UQ_cities_name', ['name'])
export class City {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_cities' })
  id!: number;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @OneToMany(() => DeliveryZone, (zone) => zone.city)
  deliveryZones?: Relation<DeliveryZone>[];
}
