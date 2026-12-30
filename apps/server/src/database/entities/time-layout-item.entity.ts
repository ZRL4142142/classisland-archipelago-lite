import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { TimeLayoutEntity } from './time-layout.entity';

@Entity('time_layout_items')
export class TimeLayoutItemEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  layoutId!: string;

  @ManyToOne(() => TimeLayoutEntity, (layout) => layout.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'layoutId' })
  layout?: TimeLayoutEntity;

  @Column({ type: 'int', default: 0 })
  sortOrder!: number;

  /** "HH:mm:ss" */
  @Column({ type: 'varchar', length: 16 })
  startTime!: string;

  @Column({ type: 'varchar', length: 16 })
  endTime!: string;

  @Column({ type: 'int', default: 0 })
  timeType!: number;

  @Column({ type: 'boolean', default: false })
  isHideDefault!: boolean;

  @Column({ type: 'varchar', length: 36, default: '' })
  defaultClassId!: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  breakName!: string;
}
