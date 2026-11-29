import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity.js';

export enum OtpPurpose {
  REGISTER = 'register',
  PASSWORD_RESET = 'password_reset',
  PHONE_CHANGE = 'phone_change',
}

@Entity('otp_challenges')
@Index('idx_otp_phone_purpose_consumed', ['phone', 'purpose', 'consumed_at'])
@Check('chk_otp_attempts', '"attempt_count" BETWEEN 0 AND 5')
export class OtpChallenge {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'enum', enum: OtpPurpose, enumName: 'otp_purpose' })
  purpose!: OtpPurpose;

  @Column({ type: 'varchar', length: 20 })
  phone!: string;

  // Hash of the 6-digit code. Never the raw code.
  @Column({ type: 'varchar', length: 255 })
  code_hash!: string;

  @Column({ type: 'timestamptz' })
  expires_at!: Date;

  @Column({ type: 'integer', default: 0 })
  attempt_count!: number;

  @Column({ type: 'timestamptz', nullable: true })
  consumed_at!: Date | null;

  @Column({ type: 'integer', nullable: true })
  user_id!: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User | null;

  // Registration only.
  @Column({ type: 'varchar', length: 100, nullable: true })
  first_name!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  last_name!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  password_hash!: string | null;

  // Phone change only.
  @Column({ type: 'varchar', length: 20, nullable: true })
  new_phone!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;
}
