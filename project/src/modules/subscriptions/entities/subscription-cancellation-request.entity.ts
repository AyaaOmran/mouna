import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { User } from '../../identity/entities/user.entity.js';
import { Subscription } from './subscription.entity.js';

export const CANCELLATION_REQUEST_STATUSES = ['pending', 'approved', 'rejected'] as const;

export type CancellationRequestStatus = (typeof CANCELLATION_REQUEST_STATUSES)[number];

@Entity('subscription_cancellation_requests')
export class SubscriptionCancellationRequest {
  @PrimaryGeneratedColumn({
    primaryKeyConstraintName: 'PK_subscription_cancellation_requests',
  })
  id!: number;

  @Column({ type: 'integer' })
  subscription_id!: number;

  @ManyToOne(() => Subscription, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'subscription_id',
    foreignKeyConstraintName: 'FK_subscription_cancellation_requests_subscription',
  })
  subscription!: Relation<Subscription>;

  @Column({ type: 'timestamptz' })
  requested_at!: Date;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  @Column({
    type: 'enum',
    enum: CANCELLATION_REQUEST_STATUSES,
    enumName: 'cancellation_request_status',
    default: 'pending',
  })
  status!: CancellationRequestStatus;

  @Column({ type: 'integer', nullable: true })
  reviewed_by!: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'reviewed_by',
    foreignKeyConstraintName: 'FK_subscription_cancellation_requests_reviewed_by',
  })
  reviewer!: Relation<User> | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewed_at!: Date | null;
}