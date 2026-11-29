import { Check, Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Singleton preparation configuration; seed uses `id = 1`. */
@Entity('delivery_settings')
@Check('"min_preparation_hours" >= 0')
@Check('id = 1')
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