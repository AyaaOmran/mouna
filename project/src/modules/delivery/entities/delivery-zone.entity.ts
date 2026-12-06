import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';

import { City } from './city.entity.js';

@Entity('delivery_zones')
@Check('CHK_delivery_zones_fee_nonneg', '"fee" >= 0')
@Index('idx_delivery_zones_city_id', ['cityId'])
export class DeliveryZone {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 255, unique: true })
  name!: string;

  /** Platform currency (SYP); stored as numeric(10,2). */
  @Column({ type: 'numeric', precision: 10, scale: 2 })
  fee!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'city_id', type: 'integer' })
  cityId!: number;

  @ManyToOne(() => City, (city) => city.deliveryZones, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'city_id',
    foreignKeyConstraintName: 'FK_delivery_zones_city',
  })
  city!: Relation<City>;
}
