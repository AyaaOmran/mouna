import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { User } from '../../identity/entities/user.entity.js';
import { Order } from '../../orders/entities/order.entity.js';
import { Subscription } from '../../subscriptions/entities/subscription.entity.js';

@Entity('refunds')
@Check(
  'chk_refund_parent',
  '("order_id" IS NOT NULL) <> ("subscription_id" IS NOT NULL)',
)
@Check('chk_refund_amount', '"amount" > 0')
export class Refund {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_refunds' })
  id!: number;

  @Column({ type: 'integer', nullable: true })
  order_id!: number | null;

  @ManyToOne(() => Order, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'order_id',
    foreignKeyConstraintName: 'FK_refunds_order',
  })
  order!: Relation<Order> | null;

  @Column({ type: 'integer', nullable: true })
  subscription_id!: number | null;

  @ManyToOne(() => Subscription, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'subscription_id',
    foreignKeyConstraintName: 'FK_refunds_subscription',
  })
  subscription!: Relation<Subscription> | null;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  amount!: string;

  @Column({ type: 'text' })
  reason!: string;

  @Column({ type: 'integer' })
  recorded_by!: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'recorded_by',
    foreignKeyConstraintName: 'FK_refunds_recorded_by',
  })
  recorded_by_user!: Relation<User>;

  @Column({ type: 'timestamptz' })
  recorded_at!: Date;
}