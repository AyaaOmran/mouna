import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { ShippingCity } from '../../delivery/entities/shipping-city.entity.js';
import { ShippingCountry } from '../../delivery/entities/shipping-country.entity.js';
import { Order } from './order.entity.js';

@Entity('order_shipping_details')
@Index('idx_order_shipping_details_shipping_city_id', ['shipping_city_id'])
export class OrderShippingDetail {
  @PrimaryColumn({ type: 'integer', primaryKeyConstraintName: 'PK_order_shipping_details' })
  order_id!: number;

  @OneToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'order_id',
    foreignKeyConstraintName: 'FK_order_shipping_details_order',
  })
  order!: Relation<Order>;

  @Column({ type: 'integer' })
  shipping_country_id!: number;

  @ManyToOne(() => ShippingCountry, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'shipping_country_id',
    foreignKeyConstraintName: 'FK_order_shipping_details_country',
  })
  shipping_country!: Relation<ShippingCountry>;

  @Column({ type: 'integer', nullable: true })
  shipping_city_id!: number | null;

  @ManyToOne(() => ShippingCity, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'shipping_city_id',
    foreignKeyConstraintName: 'FK_order_shipping_details_shipping_city',
  })
  shipping_city!: Relation<ShippingCity> | null;

  @Column({ type: 'varchar', length: 255 })
  recipient_city!: string;

  @Column({ type: 'varchar', length: 255 })
  recipient_name!: string;

  @Column({ type: 'varchar', length: 20 })
  recipient_phone!: string;

  @Column({ type: 'text' })
  recipient_address!: string;

  @Column({ type: 'date', nullable: true })
  preferred_send_date!: string | null;

  @Column({ type: 'text', nullable: true })
  shipping_notes!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  shipping_company_name!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  tracking_number!: string | null;
}