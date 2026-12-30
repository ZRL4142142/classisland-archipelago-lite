import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { AUDIT_EVENT_LABELS, type AuditLogDto, type Paginated } from '@archipelago/shared';
import { AuditLogEntity } from '../../database/entities';

export interface CreateAuditInput {
  instanceId: number;
  cuid: string;
  instanceName: string;
  event: number;
  payload: unknown;
  timestampUtc: number;
}

@Injectable()
export class AuditsService {
  constructor(@InjectRepository(AuditLogEntity) private readonly repo: Repository<AuditLogEntity>) {}

  async create(input: CreateAuditInput): Promise<AuditLogDto> {
    const entity = await this.repo.save(
      this.repo.create({
        instanceId: input.instanceId,
        cuid: input.cuid,
        instanceName: input.instanceName,
        event: input.event,
        payload: input.payload ?? null,
        timestampUtc: String(input.timestampUtc ?? Math.floor(Date.now() / 1000)),
      }),
    );
    return this.toDto(entity);
  }

  async list(query: { instanceId?: number; event?: number; page: number; pageSize: number }): Promise<Paginated<AuditLogDto>> {
    const qb = this.repo.createQueryBuilder('a');
    if (query.instanceId !== undefined) qb.andWhere('a.instanceId = :instanceId', { instanceId: query.instanceId });
    if (query.event !== undefined) qb.andWhere('a.event = :event', { event: query.event });
    const total = await qb.getCount();
    const rows = await qb
      .orderBy('a.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getMany();
    return { items: rows.map((row) => this.toDto(row)), total, page: query.page, pageSize: query.pageSize };
  }

  async recent(limit = 6): Promise<AuditLogDto[]> {
    const rows = await this.repo.find({ order: { id: 'DESC' }, take: limit });
    return rows.map((row) => this.toDto(row));
  }

  async countLast24h(): Promise<number> {
    return this.repo.count({ where: { receivedAt: MoreThanOrEqual(new Date(Date.now() - 24 * 3600 * 1000)) } });
  }

  private toDto(entity: AuditLogEntity): AuditLogDto {
    return {
      id: entity.id,
      instanceId: entity.instanceId,
      instanceName: entity.instanceName,
      cuid: entity.cuid,
      event: entity.event,
      eventName: AUDIT_EVENT_LABELS[entity.event] ?? `事件 ${entity.event}`,
      payload: entity.payload,
      timestampUtc: Number(entity.timestampUtc ?? 0),
      receivedAt: entity.receivedAt.toISOString(),
    };
  }
}
