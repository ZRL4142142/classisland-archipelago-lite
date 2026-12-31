import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CONFIG_TYPE_LABELS,
  CONFIG_TYPE_LOGS,
  parseLogSnapshot,
  summarizeLogEntries,
  type ConfigUploadDto,
  type LogSnapshotDto,
  type Paginated,
} from '@archipelago/shared';
import { ConfigUploadEntity } from '../../database/entities';

export interface CreateUploadInput {
  instanceId: number;
  cuid: string;
  instanceName: string;
  requestGuid: string;
  configType: number;
  payload: string;
}

@Injectable()
export class UploadsService {
  constructor(@InjectRepository(ConfigUploadEntity) private readonly repo: Repository<ConfigUploadEntity>) {}

  async create(input: CreateUploadInput): Promise<ConfigUploadDto> {
    const entity = await this.repo.save(
      this.repo.create({
        instanceId: input.instanceId,
        cuid: input.cuid,
        instanceName: input.instanceName,
        requestGuid: input.requestGuid,
        configType: input.configType,
        payload: input.payload,
      }),
    );
    return this.toDto(entity);
  }

  async list(query: { instanceId?: number; configType?: number; page: number; pageSize: number }): Promise<Paginated<ConfigUploadDto>> {
    const qb = this.repo.createQueryBuilder('u');
    if (query.instanceId !== undefined) qb.andWhere('u.instanceId = :instanceId', { instanceId: query.instanceId });
    if (query.configType !== undefined) qb.andWhere('u.configType = :configType', { configType: query.configType });
    const total = await qb.getCount();
    const rows = await qb
      .orderBy('u.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getMany();
    return { items: rows.map((row) => this.toDto(row)), total, page: query.page, pageSize: query.pageSize };
  }

  async detail(id: number): Promise<ConfigUploadDto> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('上传记录不存在');
    return this.toDto(entity);
  }

  async remove(id: number): Promise<void> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('上传记录不存在');
    await this.repo.remove(entity);
  }

  async count(): Promise<number> {
    return this.repo.count();
  }

  /** 把某条日志类上传解析成结构化运行日志快照 */
  async getLogSnapshot(id: number): Promise<LogSnapshotDto> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('上传记录不存在');
    return this.toLogSnapshot(entity);
  }

  /** 某实例最新一份日志快照（ConfigUpload 类型 5 = Logs）；没有则返回 null */
  async latestLogSnapshot(instanceId: number): Promise<LogSnapshotDto | null> {
    const entity = await this.repo.findOne({
      where: { instanceId, configType: CONFIG_TYPE_LOGS },
      order: { id: 'DESC' },
    });
    return entity ? this.toLogSnapshot(entity) : null;
  }

  private toLogSnapshot(entity: ConfigUploadEntity): LogSnapshotDto {
    const entries = parseLogSnapshot(entity.payload);
    return {
      uploadId: entity.id,
      instanceId: entity.instanceId,
      instanceName: entity.instanceName,
      cuid: entity.cuid,
      requestGuid: entity.requestGuid,
      createdAt: entity.createdAt.toISOString(),
      summary: summarizeLogEntries(entries),
      entries,
    };
  }

  private toDto(entity: ConfigUploadEntity): ConfigUploadDto {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(entity.payload);
    } catch {
      parsed = null;
    }
    return {
      id: entity.id,
      instanceId: entity.instanceId,
      instanceName: entity.instanceName,
      cuid: entity.cuid,
      requestGuid: entity.requestGuid,
      configType: entity.configType,
      configTypeName: CONFIG_TYPE_LABELS[entity.configType] ?? `类型 ${entity.configType}`,
      payload: entity.payload,
      parsed,
      createdAt: entity.createdAt.toISOString(),
    };
  }
}
