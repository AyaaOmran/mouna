import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { ShippingCountry } from '../../delivery/entities/shipping-country.entity.js';
import { Order } from './order.entity.js';

@Entity('order_shipping_details')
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