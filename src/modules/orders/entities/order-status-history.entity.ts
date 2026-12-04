import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { User } from '../../identity/entities/user.entity.js';
import { ORDER_STATUSES, type OrderStatus } from './order-enums.js';
import { Order } from './order.entity.js';

@Entity('order_status_histories')
@Index('idx_order_status_histories_order_changed_id', ['order_id', 'changed_at', 'id'])
export class OrderStatusHistory {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_order_status_histories' })
  id!: number;

  @Column({ type: 'integer' })
  order_id!: number;

  @ManyToOne(() => Order, (order) => order.status_histories, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'order_id',
    foreignKeyConstraintName: 'FK_order_status_histories_order',
  })
  order!: Relation<Order>;

  @Column({ type: 'enum', enum: ORDER_STATUSES, enumName: 'order_status' })
  status!: OrderStatus;

  @Column({ type: 'integer', nullable: true })
  changed_by!: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'changed_by',
    foreignKeyConstraintName: 'FK_order_status_histories_changed_by',
  })
  changed_by_user!: Relation<User> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  changed_at!: Date;

  @Column({ type: 'text', nullable: true })
  note!: string | null;
}
