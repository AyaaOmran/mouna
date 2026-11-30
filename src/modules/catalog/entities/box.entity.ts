import { Column, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryColumn, type Relation } from 'typeorm';
import { VoiceMessage } from '../../grandmas/entities/voice-message.entity.js';
import { Product } from './product.entity.js';

@Entity('boxes')
export class Box {
  @PrimaryColumn({ type: 'integer', primaryKeyConstraintName: 'PK_boxes' }) product_id!: number;
  @OneToOne(() => Product, { nullable: false }) @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'FK_boxes_product' }) product!: Relation<Product>;
  @Column({ type: 'integer', nullable: true }) voice_message_id!: number | null;
  @ManyToOne(() => VoiceMessage, { nullable: true }) @JoinColumn({ name: 'voice_message_id', foreignKeyConstraintName: 'FK_boxes_voice_message' }) voice_message!: Relation<VoiceMessage> | null;
}
