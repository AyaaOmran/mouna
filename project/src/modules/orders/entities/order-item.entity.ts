import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Product } from '../../catalog/entities/product.entity.js';
import { Order } from './order.entity.js';

@Entity('order_items')
@Check('chk_order_item_quantity', '"quantity" > 0')
export class OrderItem {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_order_items' })
  id!: number;

  @Column({ type: 'integer' })
  order_id!: number;

  @ManyToOne(() => Order, (order) => order.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'order_id',
    foreignKeyConstraintName: 'FK_order_items_order',
  })
  order!: Relation<Order>;

  @Column({ type: 'integer' })
  product_id!: number;

  @ManyToOne(() => Product, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'product_id',
    foreignKeyConstraintName: 'FK_order_items_product',
  })
  product!: Relation<Product>;

  @Column({ type: 'varchar', length: 200 })
  product_name!: string;

  @Column({ type: 'numeric' })
  quantity!: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  unit_price!: string;
}