import {
  Check,
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';

import { ShippingCity } from './shipping-city.entity.js';

@Entity('shipping_countries')
@Check('CHK_shipping_countries_fee_nonneg', '"fee" >= 0')
export class ShippingCountry {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 255, unique: true })
  name!: string;

  /** Platform currency (SYP); stored as numeric(10,2). */
  @Column({ type: 'numeric', precision: 10, scale: 2 })
  fee!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @OneToMany(() => ShippingCity, (city) => city.shippingCountry)
  shippingCities?: Relation<ShippingCity>[];
}