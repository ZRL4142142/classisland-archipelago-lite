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
import { ClassPlanClassEntity } from './class-plan-class.entity';

@Entity('class_plans')
export class ClassPlanEntity {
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

  @Column({ type: 'varchar', length: 36, default: '' })
  timeLayoutId!: string;

  @Column({ type: 'int', default: 0 })
  weekDay!: number;

  @Column({ type: 'int', default: 0 })
  weekCountDiv!: number;

  @Column({ type: 'int', default: 2 })
  weekCountDivTotal!: number;

  @Column({ type: 'boolean', default: true })
  isEnabled!: boolean;

  @Column({ type: 'simple-json', nullable: true })
  attachedObjects!: Record<string, unknown> | null;

  @OneToMany(() => ClassPlanClassEntity, (c) => c.classPlan, { cascade: true })
  classes?: ClassPlanClassEntity[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
