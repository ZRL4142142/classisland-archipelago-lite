import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { LONG_TEXT } from '../column-types';

@Entity('config_uploads')
export class ConfigUploadEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'int' })
  instanceId!: number;

  @Column({ type: 'varchar', length: 36 })
  cuid!: string;

  @Column({ type: 'varchar', length: 128, default: '' })
  instanceName!: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  requestGuid!: string;

  @Index()
  @Column({ type: 'int', default: 0 })
  configType!: number;

  @Column({ type: LONG_TEXT })
  payload!: string;

  @CreateDateColumn()
  createdAt!: Date;
}
