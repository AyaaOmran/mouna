import { Check, Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('delivery_zones')
@Check('CHK_delivery_zones_fee_nonneg', '"fee" >= 0')
export class DeliveryZone {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 255, unique: true })
  name!: string;

  /** Platform currency (SYP); stored as numeric(10,2). */
  @Column({ type: 'numeric', precision: 10, scale: 2 })
  fee!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;
}