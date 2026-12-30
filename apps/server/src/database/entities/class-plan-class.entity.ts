import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ClassPlanEntity } from './class-plan.entity';

@Entity('class_plan_classes')
export class ClassPlanClassEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  classPlanId!: string;

  @ManyToOne(() => ClassPlanEntity, (plan) => plan.classes, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'classPlanId' })
  classPlan?: ClassPlanEntity;

  @Column({ type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ type: 'varchar', length: 36, default: '' })
  subjectId!: string;

  @Column({ type: 'boolean', default: false })
  isChangedClass!: boolean;

  @Column({ type: 'boolean', default: true })
  isEnabled!: boolean;
}
