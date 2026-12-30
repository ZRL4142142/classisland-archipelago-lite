import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ConsoleCommandType } from '@archipelago/shared';
import { CommandResultEntity } from './command-result.entity';

@Entity('commands')
export class CommandEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 32 })
  type!: ConsoleCommandType;

  @Column({ type: 'simple-json', nullable: true })
  payload!: unknown;

  @Column({ type: 'varchar', length: 255, default: '' })
  targetSummary!: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  note!: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  createdBy!: string;

  @OneToMany(() => CommandResultEntity, (r) => r.command, { cascade: true })
  results?: CommandResultEntity[];

  @CreateDateColumn()
  createdAt!: Date;
}
