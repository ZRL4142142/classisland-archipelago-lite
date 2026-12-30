import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { DistributionKind, ScopeType } from '@archipelago/shared';

@Entity('distribution_sets')
export class DistributionSetEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'varchar', length: 32 })
  kind!: DistributionKind;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  description!: string;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'global' })
  scopeType!: ScopeType;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  scopeId!: string | null;

  @Column({ type: 'boolean', default: true })
  enabled!: boolean;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'simple-json', nullable: true })
  data!: unknown;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
