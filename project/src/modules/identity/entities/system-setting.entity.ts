import {
  Check,
  Column,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('system_settings')
@Check('chk_system_settings_singleton', '"id" = 1')
@Check(
  'chk_system_settings_commission',
  '"commission_rate" >= 0 AND "commission_rate" <= 100',
)
@Check('chk_system_settings_deadline', '"payment_deadline_minutes" > 0')
export class SystemSetting {
  // Single-row table. The CHECK above forces id = 1.
  @PrimaryColumn({ type: 'integer', default: 1 })
  id!: number;

  @Column({ type: 'varchar', length: 100 })
  platform_name!: string;

  // ADR-017 / ADR-002: SYP only. There is no language column.
  @Column({ type: 'varchar', length: 3, default: 'SYP' })
  currency!: string;

  // Subscription payment deadline only (orders have no deadline). Null until the platform owner approves a launch value.
  @Column({ type: 'integer', nullable: true })
  payment_deadline_minutes!: number | null;

  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true })
  commission_rate!: string | null;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
