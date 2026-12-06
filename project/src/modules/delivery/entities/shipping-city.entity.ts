import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  type Relation,
} from 'typeorm';

import { ShippingCountry } from './shipping-country.entity.js';

@Entity('shipping_cities')
@Unique('UQ_shipping_cities_country_name', ['shippingCountryId', 'name'])
@Index('idx_shipping_cities_shipping_country_id', ['shippingCountryId'])
export class ShippingCity {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_shipping_cities' })
  id!: number;

  @Column({ name: 'shipping_country_id', type: 'integer' })
  shippingCountryId!: number;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @ManyToOne(() => ShippingCountry, (country) => country.shippingCities, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'shipping_country_id',
    foreignKeyConstraintName: 'FK_shipping_cities_shipping_country',
  })
  shippingCountry!: Relation<ShippingCountry>;
}
