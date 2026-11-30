import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Subscription } from './subscription.entity.js';

export const SUBSCRIPTION_DELIVERY_STATUSES = [
  'scheduled',
  'preparing',
  'delivered',
  'cancelled',
] as const;

export type SubscriptionDeliveryStatus = (typeof SUBSCRIPTION_DELIVERY_STATUSES)[number];

@Entity('subscription_deliveries')
@Index('idx_subscription_deliveries_subscription_status_delivery_date', [
  'subscription_id',
  'status',
  'delivery_date',
])
export class SubscriptionDelivery {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_subscription_deliveries' })
  id!: number;

  @Column({ type: 'integer' })
  subscription_id!: number;

  @ManyToOne(() => Subscription, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'subscription_id',
    foreignKeyConstraintName: 'FK_subscription_deliveries_subscription',
  })
  subscription!: Relation<Subscription>;

  @Column({ type: 'date' })
  delivery_date!: string;

  @Column({
    type: 'enum',
    enum: SUBSCRIPTION_DELIVERY_STATUSES,
    enumName: 'subscription_delivery_status',
    default: 'scheduled',
  })
  status!: SubscriptionDeliveryStatus;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}