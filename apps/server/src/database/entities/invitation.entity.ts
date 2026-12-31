import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { UserRole } from '@archipelago/shared';

/** 成员邀请链接：凭 token 自助注册为指定角色 */
@Entity('invitations')
export class InvitationEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  token!: string;

  @Column({ type: 'varchar', length: 16, default: 'viewer' })
  role!: UserRole;

  @Column({ type: 'varchar', length: 128, default: '' })
  note!: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  createdBy!: string;

  @Column({ type: 'datetime', nullable: true })
  expiresAt!: Date | null;

  @Column({ type: 'datetime', nullable: true })
  usedAt!: Date | null;

  @Column({ type: 'int', nullable: true })
  usedByUserId!: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  usedByUsername!: string | null;

  @CreateDateColumn()
  createdAt!: Date;
}
