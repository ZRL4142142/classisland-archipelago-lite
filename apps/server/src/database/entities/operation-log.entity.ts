import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** 控制面操作审计：记录谁（人或 AI）通过 MCP / 管理 API 发起的写操作及其结果 */
@Entity('operation_logs')
export class OperationLogEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  actor!: string;

  @Column({ type: 'varchar', length: 16, default: 'admin' })
  actorRole!: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  action!: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  target!: string;

  @Column({ type: 'simple-json', nullable: true })
  detail!: unknown;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'ok' })
  outcome!: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  message!: string;

  @CreateDateColumn()
  createdAt!: Date;
}
