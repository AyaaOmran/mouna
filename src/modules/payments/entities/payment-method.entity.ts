import { Check, Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { PaymentMethodType } from '../enums/payment-method-type.enum.js';

@Entity('payment_methods')
@Check('CHK_payment_methods_type', `"type" IN ('cash_on_delivery', 'electronic')`)
export class PaymentMethod {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 255, unique: true })
  name!: string;

  /** `varchar(32)` in the database; values enforced by CHECK (migration). */
  @Column({
    type: 'varchar',
    length: 32,
  })
  type!: PaymentMethodType;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;
}