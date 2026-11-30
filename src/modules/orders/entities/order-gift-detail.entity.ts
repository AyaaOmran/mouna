import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { DeliveryZone } from '../../delivery/entities/delivery-zone.entity.js';
import { Order } from './order.entity.js';

@Entity('order_gift_details')
export class OrderGiftDetail {
  @PrimaryColumn({ type: 'integer', primaryKeyConstraintName: 'PK_order_gift_details' })
  order_id!: number;

  @OneToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'order_id',
    foreignKeyConstraintName: 'FK_order_gift_details_order',
  })
  order!: Relation<Order>;

  @Column({ type: 'varchar', length: 255, nullable: true })
  recipient_name!: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  recipient_phone!: string | null;

  @Column({ type: 'integer', nullable: true })
  recipient_delivery_zone_id!: number | null;

  @ManyToOne(() => DeliveryZone, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'recipient_delivery_zone_id',
    foreignKeyConstraintName: 'FK_order_gift_details_zone',
  })
  recipient_delivery_zone!: Relation<DeliveryZone> | null;

  @Column({ type: 'text', nullable: true })
  recipient_address!: string | null;

  @Column({ type: 'varchar', length: 255 })
  wrapping_type!: string;

  @Column({ type: 'text', nullable: true })
  card_message!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  sender_name!: string | null;

  @Column({ type: 'boolean' })
  hide_sender!: boolean;
}