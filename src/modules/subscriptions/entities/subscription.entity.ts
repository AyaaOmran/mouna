import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Address } from '../../identity/entities/address.entity.js';
import { User } from '../../identity/entities/user.entity.js';
import { PaymentMethod } from '../../payments/entities/payment-method.entity.js';
import { SubscriptionPlan } from './subscription-plan.entity.js';

export const SUBSCRIPTION_STATUSES = [
  'pending_payment',
  'active',
  'completed',
  'cancelled',
] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

@Entity('subscriptions')
@Check('chk_subscription_total_price', '"total_price" = "subtotal" + "fee_amount"')
@Index('idx_subscriptions_status_payment_deadline', ['status', 'payment_deadline'])
export class Subscription {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_subscriptions' })
  id!: number;

  @Column({ type: 'integer' })
  plan_id!: number;

  @ManyToOne(() => SubscriptionPlan, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'plan_id',
    foreignKeyConstraintName: 'FK_subscriptions_plan',
  })
  plan!: Relation<SubscriptionPlan>;

  @Column({ type: 'integer' })
  customer_id!: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'customer_id',
    foreignKeyConstraintName: 'FK_subscriptions_customer',
  })
  customer!: Relation<User>;

  @Column({ type: 'integer' })
  address_id!: number;

  @ManyToOne(() => Address, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'address_id',
    foreignKeyConstraintName: 'FK_subscriptions_address',
  })
  address!: Relation<Address>;

  @Column({
    type: 'enum',
    enum: SUBSCRIPTION_STATUSES,
    enumName: 'subscription_status',
    default: 'pending_payment',
  })
  status!: SubscriptionStatus;

  @Column({ type: 'date' })
  start_date!: string;

  @Column({ type: 'date', nullable: true })
  end_date!: string | null;

  @Column({ type: 'integer', nullable: true })
  payment_method_id!: number | null;

  @ManyToOne(() => PaymentMethod, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'payment_method_id',
    foreignKeyConstraintName: 'FK_subscriptions_payment_method',
  })
  payment_method!: Relation<PaymentMethod> | null;

  @Column({ type: 'timestamptz', nullable: true })
  payment_deadline!: Date | null;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  subtotal!: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  fee_amount!: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  total_price!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}