import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { CommandDeliveryStatus } from '@archipelago/shared';
import { CommandEntity } from './command.entity';

@Entity('command_results')
export class CommandResultEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'int' })
  commandId!: number;

  @ManyToOne(() => CommandEntity, (c) => c.results, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'commandId' })
  command?: CommandEntity;

  @Column({ type: 'int' })
  instanceId!: number;

  @Column({ type: 'varchar', length: 36 })
  cuid!: string;

  @Column({ type: 'varchar', length: 128, default: '' })
  instanceName!: string;

  @Column({ type: 'varchar', length: 16 })
  status!: CommandDeliveryStatus;

  @Column({ type: 'varchar', length: 255, nullable: true })
  error!: string | null;
}
