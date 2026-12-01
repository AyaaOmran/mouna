import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Product } from './product.entity.js';

@Entity('product_images')
export class ProductImage {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_product_images' }) id!: number;
  @Column({ type: 'integer' }) product_id!: number;
  @ManyToOne(() => Product, { nullable: false }) @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_product_images_product' }) product!: Relation<Product>;
  @Column({ type: 'varchar' }) image_url!: string;
}
