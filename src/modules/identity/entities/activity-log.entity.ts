import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity.js';

@Entity('activity_logs')
@Index('idx_activity_logs_user', ['user_id'])
@Index('idx_activity_logs_entity_type', ['entity_type'])
@Index('idx_activity_logs_occurred_at', ['occurred_at'])
export class ActivityLog {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'integer' })
  user_id!: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'varchar', length: 100 })
  action!: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  entity_type!: string | null;

  @Column({ type: 'integer', nullable: true })
  entity_id!: number | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  occurred_at!: Date;
}
