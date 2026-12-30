import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';
import type { DataSourceKind } from '@archipelago/shared';

@Entity('instance_versions')
@Unique('uq_instance_kind', ['instanceId', 'kind'])
export class InstanceVersionEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'int' })
  instanceId!: number;

  @Column({ type: 'varchar', length: 32 })
  kind!: DataSourceKind;

  @Column({ type: 'int', default: 0 })
  version!: number;
}
