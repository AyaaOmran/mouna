import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Grandma } from '../../grandmas/entities/grandma.entity.js';
import { Address } from '../../identity/entities/address.entity.js';
import { User } from '../../identity/entities/user.entity.js';
import { DeliveryPeriod } from '../../delivery/entities/delivery-period.entity.js';
import { PaymentMethod } from '../../payments/entities/payment-method.entity.js';
import {
  ORDER_PAYMENT_STATUSES,
  ORDER_STATUSES,
  ORDER_TYPES,
  type OrderPaymentStatus,
  type OrderStatus,
  type OrderType,
} from './order-enums.js';
import { OrderItem } from './order-item.entity.js';
import { OrderStatusHistory } from './order-status-history.entity.js';

export {
  ORDER_PAYMENT_STATUSES,
  ORDER_STATUSES,
  ORDER_TYPES,
  type OrderPaymentStatus,
  type OrderStatus,
  type OrderType,
};

@Entity('orders')
@Check('chk_order_total_amount', '"total_amount" = "subtotal" + "fee_amount"')
@Index('idx_orders_inventory_held_status', ['inventory_held', 'status'])
@Index('idx_orders_customer_status_created', ['customer_id', 'status', 'created_at'])
@Index('idx_orders_grandma_status_delivery', ['grandma_id', 'status', 'delivery_date'])
export class Order {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_orders' })
  id!: number;

  @Column({ type: 'integer' })
  customer_id!: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'customer_id',
    foreignKeyConstraintName: 'FK_orders_customer',
  })
  customer!: Relation<User>;

  @Column({ type: 'integer' })
  grandma_id!: number;

  @ManyToOne(() => Grandma, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'grandma_id',
    foreignKeyConstraintName: 'FK_orders_grandma',
  })
  grandma!: Relation<Grandma>;

  @Column({ type: 'enum', enum: ORDER_TYPES, enumName: 'order_type' })
  order_type!: OrderType;

  @Column({ type: 'boolean', default: false })
  is_scheduled!: boolean;

  @Column({ type: 'boolean', default: false })
  is_gift!: boolean;

  @Column({ type: 'enum', enum: ORDER_STATUSES, enumName: 'order_status', default: 'pending' })
  status!: OrderStatus;

  @Column({
    type: 'enum',
    enum: ORDER_PAYMENT_STATUSES,
    enumName: 'order_payment_status',
    default: 'unpaid',
  })
  payment_status!: OrderPaymentStatus;

  @Column({ type: 'integer', nullable: true })
  payment_method_id!: number | null;

  @ManyToOne(() => PaymentMethod, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'payment_method_id',
    foreignKeyConstraintName: 'FK_orders_payment_method',
  })
  payment_method!: Relation<PaymentMethod> | null;

  @Column({ type: 'integer', nullable: true })
  address_id!: number | null;

  @ManyToOne(() => Address, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'address_id',
    foreignKeyConstraintName: 'FK_orders_address',
  })
  address!: Relation<Address> | null;

  @Column({ type: 'date', nullable: true })
  delivery_date!: string | null;

  @Column({ type: 'integer', nullable: true })
  delivery_period_id!: number | null;

  @ManyToOne(() => DeliveryPeriod, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'delivery_period_id',
    foreignKeyConstraintName: 'FK_orders_delivery_period',
  })
  delivery_period!: Relation<DeliveryPeriod> | null;

  @Column({ type: 'date', nullable: true })
  prepare_start_date!: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  subtotal!: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  fee_amount!: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  total_amount!: string;

  @Column({ type: 'text', nullable: true })
  customer_notes!: string | null;

  @Column({ type: 'text', nullable: true })
  delivery_responsible_note!: string | null;

  @Column({ type: 'text', nullable: true })
  cancel_reason!: string | null;

  @Column({ type: 'boolean', default: false })
  inventory_held!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;

  @OneToMany(() => OrderItem, (item) => item.order)
  items?: Relation<OrderItem[]>;

  @OneToMany(() => OrderStatusHistory, (history) => history.order)
  status_histories?: Relation<OrderStatusHistory[]>;
}