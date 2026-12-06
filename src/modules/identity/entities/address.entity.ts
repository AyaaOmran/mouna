import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { City } from '../../delivery/entities/city.entity.js';
import { DeliveryZone } from '../../delivery/entities/delivery-zone.entity.js';
import { User } from './user.entity.js';

@Entity('addresses')
@Index('uq_user_default_address', ['user_id'], {
  unique: true,
  where: '"is_default" = true AND "deleted_at" IS NULL',
})
@Index('idx_addresses_active_by_user', ['user_id'], {
  where: '"deleted_at" IS NULL',
})
@Index('idx_addresses_city_id', ['city_id'])
export class Address {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_addresses' })
  id!: number;

  @Column({ type: 'integer' })
  user_id!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_addresses_user' })
  user?: User;

  @Column({ type: 'integer' })
  delivery_zone_id!: number;

  @ManyToOne(() => DeliveryZone, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'delivery_zone_id',
    foreignKeyConstraintName: 'FK_addresses_delivery_zone',
  })
  delivery_zone?: DeliveryZone;

  @Column({ type: 'integer' })
  city_id!: number;

  @ManyToOne(() => City, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({
    name: 'city_id',
    foreignKeyConstraintName: 'FK_addresses_city',
  })
  cityEntity?: Relation<City>;

  @Column({ type: 'varchar', length: 255 })
  city!: string;

  @Column({ type: 'varchar', length: 255 })
  street!: string;

  @Column({ type: 'text', nullable: true })
  access_details!: string | null;

  @Column({ type: 'varchar', length: 20 })
  phone!: string;

  @Column({ type: 'boolean', default: false })
  is_default!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  deleted_at!: Date | null;
}