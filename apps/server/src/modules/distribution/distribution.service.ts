import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DEFAULT_CREDENTIALS,
  DEFAULT_POLICY,
  type DistributionKind,
  type DistributionSetDto,
  type ScopeType,
} from '@archipelago/shared';
import { DistributionSetEntity } from '../../database/entities';
import { ResolutionService } from '../resolution/resolution.service';
import { VersionsService } from '../versions/versions.service';

export const DISTRIBUTION_KINDS: DistributionKind[] = ['policy', 'credentials', 'defaultSettings', 'components'];

export interface DistributionInput {
  name: string;
  description?: string;
  scopeType?: ScopeType;
  scopeId?: string | null;
  enabled?: boolean;
  data?: unknown;
}

function normalizeScope(scopeType?: ScopeType, scopeId?: string | null) {
  const type: ScopeType = scopeType ?? 'global';
  if (!['global', 'group', 'instance'].includes(type)) throw new BadRequestException('scopeType 只能是 global / group / instance');
  if (type === 'global') return { scopeType: type, scopeId: null };
  if (!scopeId) throw new BadRequestException('指定分组或实例范围时必须提供 scopeId');
  return { scopeType: type, scopeId: String(scopeId) };
}

@Injectable()
export class DistributionService {
  private readonly logger = new Logger(DistributionService.name);

  constructor(
    @InjectRepository(DistributionSetEntity) private readonly repo: Repository<DistributionSetEntity>,
    private readonly resolution: ResolutionService,
    private readonly versions: VersionsService,
  ) {}

  private assertKind(kind: string): DistributionKind {
    if (!DISTRIBUTION_KINDS.includes(kind as DistributionKind)) throw new NotFoundException(`未知的分发类型：${kind}`);
    return kind as DistributionKind;
  }

  private normalizeData(kind: DistributionKind, data: unknown): unknown {
    if (kind === 'policy') return { ...DEFAULT_POLICY, ...((data ?? {}) as Record<string, unknown>) };
    if (kind === 'credentials') return { ...DEFAULT_CREDENTIALS, ...((data ?? {}) as Record<string, unknown>) };
    if (data === undefined || data === null) return {};
    if (typeof data === 'string') {
      try {
        return JSON.parse(data);
      } catch (error) {
        throw new BadRequestException(`内容不是合法 JSON：${(error as Error).message}`);
      }
    }
    return data;
  }

  toDto(entity: DistributionSetEntity): DistributionSetDto {
    return {
      id: entity.id,
      kind: entity.kind,
      name: entity.name,
      description: entity.description,
      scopeType: entity.scopeType,
      scopeId: entity.scopeId,
      enabled: entity.enabled,
      version: entity.version,
      data: entity.data,
      updatedAt: entity.updatedAt.toISOString(),
    };
  }

  async list(kind: string, filter: { scopeType?: ScopeType; scopeId?: string } = {}): Promise<DistributionSetDto[]> {
    const parsed = this.assertKind(kind);
    const qb = this.repo.createQueryBuilder('d').where('d.kind = :kind', { kind: parsed });
    if (filter.scopeType) qb.andWhere('d.scopeType = :scopeType', { scopeType: filter.scopeType });
    if (filter.scopeId) qb.andWhere('d.scopeId = :scopeId', { scopeId: filter.scopeId });
    const rows = await qb.orderBy('d.updatedAt', 'DESC').getMany();
    return rows.map((row) => this.toDto(row));
  }

  async create(kind: string, input: DistributionInput): Promise<DistributionSetDto> {
    const parsed = this.assertKind(kind);
    if (!input.name?.trim()) throw new BadRequestException('名称不能为空');
    const scope = normalizeScope(input.scopeType, input.scopeId);
    const entity = await this.repo.save(
      this.repo.create({
        kind: parsed,
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
        enabled: input.enabled ?? true,
        version: 1,
        data: this.normalizeData(parsed, input.data),
      }),
    );
    await this.bumpScopes([scope], [parsed]);
    return this.toDto(entity);
  }

  async update(kind: string, id: number, patch: Partial<DistributionInput>): Promise<DistributionSetDto> {
    const parsed = this.assertKind(kind);
    const entity = await this.repo.findOne({ where: { id, kind: parsed } });
    if (!entity) throw new NotFoundException('分发集合不存在');
    const oldScope = { scopeType: entity.scopeType, scopeId: entity.scopeId };

    let dataChanged = false;
    if (patch.name !== undefined) entity.name = patch.name.trim() || entity.name;
    if (patch.description !== undefined) entity.description = patch.description;
    if (patch.enabled !== undefined) entity.enabled = patch.enabled;
    if (patch.data !== undefined) {
      const next = this.normalizeData(parsed, patch.data);
      if (JSON.stringify(next) !== JSON.stringify(entity.data)) {
        entity.data = next;
        dataChanged = true;
      }
    }
    if (patch.scopeType !== undefined || patch.scopeId !== undefined) {
      const scope = normalizeScope(patch.scopeType ?? entity.scopeType, patch.scopeId ?? entity.scopeId);
      entity.scopeType = scope.scopeType;
      entity.scopeId = scope.scopeId;
    }
    if (dataChanged) entity.version += 1;

    const saved = await this.repo.save(entity);
    await this.bumpScopes([oldScope, { scopeType: saved.scopeType, scopeId: saved.scopeId }], [parsed]);
    return this.toDto(saved);
  }

  async remove(kind: string, id: number): Promise<void> {
    const parsed = this.assertKind(kind);
    const entity = await this.repo.findOne({ where: { id, kind: parsed } });
    if (!entity) throw new NotFoundException('分发集合不存在');
    await this.repo.remove(entity);
    await this.bumpScopes([{ scopeType: entity.scopeType, scopeId: entity.scopeId }], [parsed]);
  }

  async bump(kind: string, id: number): Promise<DistributionSetDto> {
    const parsed = this.assertKind(kind);
    const entity = await this.repo.findOne({ where: { id, kind: parsed } });
    if (!entity) throw new NotFoundException('分发集合不存在');
    entity.version += 1;
    const saved = await this.repo.save(entity);
    await this.bumpScopes([{ scopeType: saved.scopeType, scopeId: saved.scopeId }], [parsed]);
    return this.toDto(saved);
  }

  private async bumpScopes(scopes: Array<{ scopeType: ScopeType; scopeId: string | null }>, kinds: DistributionKind[]): Promise<void> {
    const seen = new Set<string>();
    const ids: number[] = [];
    for (const scope of scopes) {
      const key = `${scope.scopeType}:${scope.scopeId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const affected = await this.resolution.affectedInstances(scope.scopeType, scope.scopeId);
      ids.push(...affected.map((i) => i.id));
    }
    await this.versions.bump(ids, kinds);
  }
}
