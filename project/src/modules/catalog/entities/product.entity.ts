import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn, type Relation } from 'typeorm';
import { Category } from './category.entity.js';
import { Season } from './season.entity.js';
import { Grandma } from '../../grandmas/entities/grandma.entity.js';

@Entity('products')
@Index('idx_products_grandma_category_status', ['grandma_id', 'category_id', 'status'])
@Check('chk_product_made_to_order', `"fulfillment_type" != 'made_to_order' OR ("lead_time_days" IS NOT NULL AND "lead_time_days" > 0 AND "allow_scheduling" = true)`)
export class Product {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_products' }) id!: number;
  @Column({ type: 'integer' }) grandma_id!: number;
  @ManyToOne(() => Grandma, { nullable: false }) @JoinColumn({ name: 'grandma_id', foreignKeyConstraintName: 'FK_products_grandma' }) grandma!: Relation<Grandma>;
  @Column({ type: 'integer' }) category_id!: number;
  @ManyToOne(() => Category, { nullable: false }) @JoinColumn({ name: 'category_id', foreignKeyConstraintName: 'FK_products_category' }) category!: Relation<Category>;
  @Column({ type: 'integer', nullable: true }) season_id!: number | null;
  @ManyToOne(() => Season, { nullable: true }) @JoinColumn({ name: 'season_id', foreignKeyConstraintName: 'FK_products_season' }) season!: Relation<Season> | null;
  @Column({ type: 'varchar', length: 200 }) name!: string;
  @Column({ type: 'text', nullable: true }) description!: string | null;
  @Column({ type: 'numeric', precision: 10, scale: 2 }) price!: string;
  @Column({ type: 'varchar', length: 50 }) sale_unit!: string;
  @Column({ type: 'varchar', length: 500, nullable: true }) storage_method!: string | null;
  @Column({ type: 'enum', enum: ['draft', 'active', 'hidden'], enumName: 'product_status' }) status!: 'draft' | 'active' | 'hidden';
  @Column({ type: 'enum', enum: ['ready', 'made_to_order'], enumName: 'fulfillment_type' }) fulfillment_type!: 'ready' | 'made_to_order';
  @Column({ type: 'integer', nullable: true }) lead_time_days!: number | null;
  @Column({ type: 'numeric', nullable: true }) stock!: string | null;
  @Column({ type: 'boolean' }) allow_scheduling!: boolean;
  @Column({ type: 'boolean' }) channel_regular!: boolean;
  @Column({ type: 'boolean' }) channel_shipping!: boolean;
  @Column({ type: 'boolean' }) channel_event!: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) created_at!: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updated_at!: Date;
}
