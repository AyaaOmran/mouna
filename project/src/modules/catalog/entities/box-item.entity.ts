import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Box } from './box.entity.js';
import { Product } from './product.entity.js';

@Entity('box_items')
@Check('chk_box_item_reference', '"product_id" IS NOT NULL OR "item_name" IS NOT NULL')
@Check('chk_box_item_quantity', '"quantity" > 0')
export class BoxItem {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_box_items' }) id!: number;
  @Column({ type: 'integer' }) box_id!: number;
  @ManyToOne(() => Box, { nullable: false }) @JoinColumn({ name: 'box_id', referencedColumnName: 'product_id', foreignKeyConstraintName: 'FK_box_items_box' }) box!: Relation<Box>;
  @Column({ type: 'integer', nullable: true }) product_id!: number | null;
  @ManyToOne(() => Product, { nullable: true }) @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_box_items_product' }) product!: Relation<Product> | null;
  @Column({ type: 'varchar', length: 200, nullable: true }) item_name!: string | null;
  @Column({ type: 'numeric' }) quantity!: string;
}
