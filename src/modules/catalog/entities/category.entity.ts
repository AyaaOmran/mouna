import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('categories')
@Unique('UQ_categories_name', ['name'])
export class Category {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_categories' })
  id!: number;

  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'enum', enum: ['active', 'hidden'], enumName: 'category_status' })
  status!: 'active' | 'hidden';

  @Column({ type: 'boolean' })
  allows_shipping!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
