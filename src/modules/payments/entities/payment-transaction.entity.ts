import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Order } from '../../orders/entities/order.entity.js';
import { Subscription } from '../../subscriptions/entities/subscription.entity.js';
import {
  PAYMENT_TRANSACTION_STATUSES,
  type PaymentTransactionStatus,
} from '../enums/payment-transaction-status.enum.js';
import { PaymentMethod } from './payment-method.entity.js';

@Entity('payment_transactions')
@Unique('UQ_payment_transactions_gateway_reference', ['gateway_reference'])
@Check(
  'chk_payment_transaction_parent',
  '("order_id" IS NOT NULL) <> ("subscription_id" IS NOT NULL)',
)
export class PaymentTransaction {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_payment_transactions' })
  id!: number;

  @Column({ type: 'integer', nullable: true })
  order_id!: number | null;

  @ManyToOne(() => Order, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'order_id',
    foreignKeyConstraintName: 'FK_payment_transactions_order',
  })
  order!: Relation<Order> | null;

  @Column({ type: 'integer', nullable: true })
  subscription_id!: number | null;

  @ManyToOne(() => Subscription, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'subscription_id',
    foreignKeyConstraintName: 'FK_payment_transactions_subscription',
  })
  subscription!: Relation<Subscription> | null;

  @Column({ type: 'integer' })
  payment_method_id!: number;

  @ManyToOne(() => PaymentMethod, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'payment_method_id',
    foreignKeyConstraintName: 'FK_payment_transactions_payment_method',
  })
  payment_method!: Relation<PaymentMethod>;

  @Column({ type: 'varchar', length: 255, nullable: true })
  gateway_reference!: string | null;

  @Column({ type: 'text', nullable: true, select: false })
  payment_url!: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  amount!: string;

  @Column({
    type: 'enum',
    enum: PAYMENT_TRANSACTION_STATUSES,
    enumName: 'payment_transaction_status',
    default: 'pending',
  })
  status!: PaymentTransactionStatus;

  @Column({ type: 'text', nullable: true })
  failure_reason!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
