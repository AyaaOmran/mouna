import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn, type Relation } from 'typeorm';
import { Grandma } from './grandma.entity.js';

@Entity('voice_messages')
@Unique('UQ_voice_messages_uuid', ['uuid'])
export class VoiceMessage {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_voice_messages' })
  id!: number;

  @Column({ type: 'uuid' })
  uuid!: string;

  @Column({ type: 'integer' })
  grandma_id!: number;

  @ManyToOne(() => Grandma, { nullable: false })
  @JoinColumn({ name: 'grandma_id', foreignKeyConstraintName: 'FK_voice_messages_grandma' })
  grandma!: Relation<Grandma>;

  @Column({ type: 'varchar' })
  audio_url!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  title!: string | null;

  @Column({ type: 'enum', enum: ['active', 'inactive'], enumName: 'voice_message_status' })
  status!: 'active' | 'inactive';

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
