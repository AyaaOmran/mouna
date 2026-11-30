import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('seasons')
@Check('chk_season_dates', '"end_date" >= "start_date"')
export class Season {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_seasons' })
  id!: number;

  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'date' })
  start_date!: string;

  @Column({ type: 'date' })
  end_date!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
