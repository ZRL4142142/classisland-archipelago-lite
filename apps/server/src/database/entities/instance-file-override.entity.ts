import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import type { DataSourceKind } from '@archipelago/shared';
import { LONG_TEXT } from '../column-types';

/**
 * 实例级「集控文件」覆盖：直接保存客户端将要拉取到的文件内容（原始 JSON），
 * 优先级高于结构化对象（科目/时间表/课表/策略/凭据等）的解析结果。
 */
@Entity('instance_file_overrides')
@Unique('uq_instance_file_kind', ['instanceId', 'kind'])
export class InstanceFileOverrideEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'int' })
  instanceId!: number;

  @Column({ type: 'varchar', length: 32 })
  kind!: DataSourceKind;

  @Column({ type: LONG_TEXT })
  content!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
