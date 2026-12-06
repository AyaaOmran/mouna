import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { DeliveryZone } from '../../delivery/entities/delivery-zone.entity.js';
import { EVENT_TYPES, type EventType } from './order-enums.js';
import { Order } from './order.entity.js';

export { EVENT_TYPES, type EventType };

@Entity('order_event_details')
@Check('chk_order_event_guests_count', '"guests_count" > 0')
export class OrderEventDetail {
  @PrimaryColumn({ type: 'integer', primaryKeyConstraintName: 'PK_order_event_details' })
  order_id!: number;

  @OneToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'order_id',
    foreignKeyConstraintName: 'FK_order_event_details_order',
  })
  order!: Relation<Order>;

  @Column({ type: 'enum', enum: EVENT_TYPES, enumName: 'event_type' })
  event_type!: EventType;

  @Column({ type: 'date' })
  event_date!: string;

  @Column({ type: 'time' })
  event_time!: string;

  @Column({ type: 'integer' })
  guests_count!: number;

  @Column({ type: 'integer' })
  delivery_zone_id!: number;

  @ManyToOne(() => DeliveryZone, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'delivery_zone_id',
    foreignKeyConstraintName: 'FK_order_event_details_zone',
  })
  delivery_zone!: Relation<DeliveryZone>;

  @Column({ type: 'text' })
  event_address!: string;

  @Column({ type: 'varchar', length: 20 })
  contact_phone!: string;

  @Column({ type: 'text', nullable: true })
  special_notes!: string | null;
}