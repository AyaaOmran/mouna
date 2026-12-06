import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { OrderItem } from '../../orders/entities/order-item.entity.js';
import { Product } from '../../catalog/entities/product.entity.js';

@Entity('reviews')
@Unique('UQ_reviews_order_item_id', ['order_item_id'])
@Index('IDX_reviews_product_id', ['product_id'])
@Check('CHK_reviews_rating', '"rating" BETWEEN 1 AND 5')
@Check('CHK_reviews_comment_length', 'char_length(comment) <= 2000')
export class Review {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_reviews' })
  id!: number;

  @Column({ type: 'integer' })
  order_item_id!: number;

  @ManyToOne(() => OrderItem, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'order_item_id',
    foreignKeyConstraintName: 'FK_reviews_order_item',
  })
  order_item!: Relation<OrderItem>;

  @Column({ type: 'integer' })
  product_id!: number;

  @ManyToOne(() => Product, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_reviews_product' })
  product!: Relation<Product>;

  @Column({ type: 'integer' })
  rating!: number;

  @Column({ type: 'text', nullable: true })
  comment!: string | null;

  @Column({ type: 'timestamptz' })
  published_at!: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
