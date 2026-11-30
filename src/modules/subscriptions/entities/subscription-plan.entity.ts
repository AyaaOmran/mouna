import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Box } from '../../catalog/entities/box.entity.js';
import { Season } from '../../catalog/entities/season.entity.js';
import { Grandma } from '../../grandmas/entities/grandma.entity.js';

@Entity('subscription_plans')
@Check('chk_subscription_plan_duration_days', '"duration_days" > 0')
@Check('chk_subscription_plan_deliveries_count', '"deliveries_count" > 0')
export class SubscriptionPlan {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_subscription_plans' })
  id!: number;

  @Column({ type: 'integer' })
  grandma_id!: number;

  @ManyToOne(() => Grandma, { nullable: false })
  @JoinColumn({
    name: 'grandma_id',
    foreignKeyConstraintName: 'FK_subscription_plans_grandma',
  })
  grandma!: Relation<Grandma>;

  @Column({ type: 'integer', nullable: true })
  season_id!: number | null;

  @ManyToOne(() => Season, { nullable: true })
  @JoinColumn({
    name: 'season_id',
    foreignKeyConstraintName: 'FK_subscription_plans_season',
  })
  season!: Relation<Season> | null;

  @Column({ type: 'integer' })
  box_id!: number;

  @ManyToOne(() => Box, { nullable: false })
  @JoinColumn({
    name: 'box_id',
    referencedColumnName: 'product_id',
    foreignKeyConstraintName: 'FK_subscription_plans_box',
  })
  box!: Relation<Box>;

  @Column({ type: 'enum', enum: ['weekly', 'seasonal'], enumName: 'plan_type' })
  plan_type!: 'weekly' | 'seasonal';

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'varchar', nullable: true })
  image_url!: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  price!: string;

  @Column({ type: 'integer' })
  duration_days!: number;

  @Column({ type: 'integer' })
  deliveries_count!: number;

  @Column({
    type: 'enum',
    enum: ['active', 'unavailable'],
    enumName: 'plan_availability_status',
  })
  availability_status!: 'active' | 'unavailable';

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}