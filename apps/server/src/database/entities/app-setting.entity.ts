import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { LONG_TEXT } from '../column-types';

@Entity('app_settings')
export class AppSettingEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  key!: string;

  @Column({ type: LONG_TEXT, nullable: true })
  value!: string | null;

  @UpdateDateColumn()
  updatedAt!: Date;
}
