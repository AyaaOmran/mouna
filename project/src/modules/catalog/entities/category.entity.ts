import {
  Column,
  CreateDateColumn,
  Entity,
  Check,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('categories')
@Unique('UQ_categories_name', ['name'])
@Index('UQ_categories_system_key', ['system_key'], { unique: true, where: '"system_key" IS NOT NULL' })
@Check('CHK_cooked_category_no_shipping', `"system_key" IS DISTINCT FROM 'cooked_food' OR "allows_shipping" = false`)
export class Category {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_categories' })
  id!: number;

  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  system_key!: string | null;

  @Column({ type: 'enum', enum: ['active', 'hidden'], enumName: 'category_status' })
  status!: 'active' | 'hidden';

  @Column({ type: 'boolean' })
  allows_shipping!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
