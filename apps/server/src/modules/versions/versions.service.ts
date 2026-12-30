import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DATA_SOURCE_KINDS, type DataSourceKind } from '@archipelago/shared';
import { InstanceVersionEntity } from '../../database/entities';
import { EventsService } from '../../common/events/events.service';
import { PushService } from '../push/push.service';

@Injectable()
export class VersionsService {
  private readonly logger = new Logger(VersionsService.name);

  constructor(
    @InjectRepository(InstanceVersionEntity) private readonly repo: Repository<InstanceVersionEntity>,
    private readonly events: EventsService,
    private readonly push: PushService,
  ) {}

  async getVersions(instanceId: number): Promise<Record<DataSourceKind, number>> {
    const rows = await this.repo.find({ where: { instanceId } });
    const result = {} as Record<DataSourceKind, number>;
    for (const kind of DATA_SOURCE_KINDS) result[kind] = 0;
    for (const row of rows) result[row.kind] = row.version;
    return result;
  }

  async getVersion(instanceId: number, kind: DataSourceKind): Promise<number> {
    const row = await this.repo.findOne({ where: { instanceId, kind } });
    return row?.version ?? 0;
  }

  /** 为实例补齐缺失的数据源版本（初始化为 1），使客户端首次拉取时能拿到全部配置 */
  async ensureInitialized(instanceIds: number[]): Promise<void> {
    for (const instanceId of [...new Set(instanceIds)]) {
      const rows = await this.repo.find({ where: { instanceId } });
      const existing = new Set(rows.map((row) => row.kind));
      for (const kind of DATA_SOURCE_KINDS) {
        if (existing.has(kind)) continue;
        await this.repo.save(this.repo.create({ instanceId, kind, version: 1 }));
      }
      if (existing.size < DATA_SOURCE_KINDS.length) {
        this.logger.log(`实例 ${instanceId} 已初始化数据源版本（缺失 ${DATA_SOURCE_KINDS.length - existing.size} 项 -> 1）`);
      }
    }
  }

  /** 递增指定实例的数据源版本，并通知在线客户端重新拉取 */
  async bump(instanceIds: number[], kinds: DataSourceKind[], options: { push?: boolean } = {}): Promise<void> {
    const uniqueIds = [...new Set(instanceIds)];
    if (uniqueIds.length === 0 || kinds.length === 0) return;

    for (const instanceId of uniqueIds) {
      for (const kind of kinds) {
        const existing = await this.repo.findOne({ where: { instanceId, kind } });
        const version = (existing?.version ?? 0) + 1;
        if (existing) {
          existing.version = version;
          await this.repo.save(existing);
        } else {
          await this.repo.save(this.repo.create({ instanceId, kind, version }));
        }
        this.events.publish({ type: 'versions.bumped', instanceId, kind, version });
      }
    }

    if (options.push !== false) {
      await this.push.notifyDataUpdated(uniqueIds);
    }
  }
}
