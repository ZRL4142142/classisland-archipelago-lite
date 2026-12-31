import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { InstanceGroupEntity } from './instance-group.entity';

@Entity('instances')
export class InstanceEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  /** 客户端唯一标识（GUID 36 位，或预登记的 pending:<uuid> 44 位），即协议中的 cuid */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  cuid!: string;

  /** 客户端自定义 ID（ClassIdentity），如班级/教室编号 */
  @Column({ type: 'varchar', length: 128, default: '' })
  clientId!: string;

  @Column({ type: 'varchar', length: 128, default: '' })
  name!: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  mac!: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  note!: string;

  @Index()
  @Column({ type: 'int', nullable: true })
  groupId!: number | null;

  @ManyToOne(() => InstanceGroupEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'groupId' })
  group?: InstanceGroupEntity | null;

  @Column({ type: 'datetime', nullable: true })
  lastSeenAt!: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  remoteAddress!: string | null;

  @CreateDateColumn()
  registeredAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
