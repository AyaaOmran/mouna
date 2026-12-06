import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('grandmas')
@Index('uq_grandma_of_month', ['is_grandma_of_month'], { unique: true, where: '"is_grandma_of_month" = true' })
export class Grandma {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_grandmas' })
  id!: number;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'varchar', nullable: true })
  image_url!: string | null;

  @Column({ type: 'text', nullable: true })
  story!: string | null;

  @Column({ type: 'text', nullable: true })
  bio!: string | null;

  @Column({ type: 'varchar', nullable: true })
  admin_phone!: string | null;

  @Column({ type: 'time', nullable: true })
  order_hours_from!: string | null;

  @Column({ type: 'time', nullable: true })
  order_hours_to!: string | null;

  @Column({ type: 'enum', enum: ['pending', 'active', 'unavailable'], enumName: 'grandma_status' })
  status!: 'pending' | 'active' | 'unavailable';

  @Column({ type: 'boolean', default: false })
  is_grandma_of_month!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
