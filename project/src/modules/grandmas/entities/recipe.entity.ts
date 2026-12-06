import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn, type Relation } from 'typeorm';
import { Grandma } from './grandma.entity.js';

@Entity('recipes')
export class Recipe {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_recipes' })
  id!: number;

  @Column({ type: 'integer' })
  grandma_id!: number;

  @ManyToOne(() => Grandma, { nullable: false })
  @JoinColumn({ name: 'grandma_id', foreignKeyConstraintName: 'FK_recipes_grandma' })
  grandma!: Relation<Grandma>;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  content!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;
}
