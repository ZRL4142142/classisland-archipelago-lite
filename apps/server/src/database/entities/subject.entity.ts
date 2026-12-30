import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { ScopeType } from '@archipelago/shared';

@Entity('subjects')
export class SubjectEntity {
  /** GUID */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Column({ type: 'varchar', length: 32, default: '' })
  initial!: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  teacherName!: string;

  @Column({ type: 'boolean', default: false })
  isOutDoor!: boolean;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'global' })
  scopeType!: ScopeType;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  scopeId!: string | null;

  @Column({ type: 'simple-json', nullable: true })
  attachedObjects!: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
