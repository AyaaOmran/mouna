import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity.js';

export enum NotificationType {
  ORDER_STATUS_CHANGED = 'order_status_changed',
  PAYMENT_REQUESTED = 'payment_requested',
  ORDER_REJECTED = 'order_rejected',
  SUBSCRIPTION_DELIVERY_UPCOMING = 'subscription_delivery_upcoming',
  SUBSCRIPTION_ACTIVATED = 'subscription_activated',
  SUBSCRIPTION_ENDED = 'subscription_ended',
}

export enum NotificationStatus {
  UNREAD = 'unread',
  READ = 'read',
}

@Entity('notifications')
@Index('idx_notifications_user_status_created', [
  'user_id',
  'status',
  'created_at',
])
export class Notification {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'integer' })
  user_id!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({
    type: 'enum',
    enum: NotificationType,
    enumName: 'notification_type',
  })
  type!: NotificationType;

  // Arabic text, stored at insert time (ADR-017).
  @Column({ type: 'text' })
  message!: string;

  @Column({
    type: 'enum',
    enum: NotificationStatus,
    enumName: 'notification_status',
    default: NotificationStatus.UNREAD,
  })
  status!: NotificationStatus;

  // FKs to orders/subscriptions are added by a later migration (Dev 3 tables).
  @Column({ type: 'integer', nullable: true })
  order_id!: number | null;

  @Column({ type: 'integer', nullable: true })
  subscription_id!: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
