import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('audit_logs')
export class AuditLogEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'int' })
  instanceId!: number;

  @Column({ type: 'varchar', length: 36 })
  cuid!: string;

  @Column({ type: 'varchar', length: 128, default: '' })
  instanceName!: string;

  @Index()
  @Column({ type: 'int' })
  event!: number;

  @Column({ type: 'simple-json', nullable: true })
  payload!: unknown;

  @Column({ type: 'bigint', default: 0 })
  timestampUtc!: string;

  @CreateDateColumn()
  receivedAt!: Date;
}
