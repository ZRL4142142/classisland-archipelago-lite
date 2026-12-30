import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { ScopeType } from '@archipelago/shared';
import { TimeLayoutItemEntity } from './time-layout-item.entity';

@Entity('time_layouts')
export class TimeLayoutEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'global' })
  scopeType!: ScopeType;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  scopeId!: string | null;

  @Column({ type: 'simple-json', nullable: true })
  attachedObjects!: Record<string, unknown> | null;

  @OneToMany(() => TimeLayoutItemEntity, (item) => item.layout, { cascade: true })
  items?: TimeLayoutItemEntity[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
