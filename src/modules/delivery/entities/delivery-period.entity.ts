import { Check, Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('delivery_periods')
@Check('CHK_delivery_periods_time_order', '"start_time" < "end_time"')
export class DeliveryPeriod {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 255, unique: true })
  name!: string;

  /** Local wall-clock time (PostgreSQL `time without time zone`). */
  @Column({ name: 'start_time', type: 'time' })
  startTime!: string;

  /** Local wall-clock time (PostgreSQL `time without time zone`). */
  @Column({ name: 'end_time', type: 'time' })
  endTime!: string;
}