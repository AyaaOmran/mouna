import { Check, Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Singleton preparation configuration; seed uses `id = 1`. */
@Entity('delivery_settings')
@Check('CHK_delivery_settings_min_preparation_hours_nonneg', '"min_preparation_hours" >= 0')
@Check('CHK_delivery_settings_singleton_id', 'id = 1')
export class DeliverySetting {
  @PrimaryColumn({ type: 'integer' })
  id!: number;

  @Column({ name: 'min_preparation_hours', type: 'integer' })
  minPreparationHours!: number;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  updatedAt!: Date;
}