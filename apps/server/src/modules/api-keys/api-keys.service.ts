import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { ApiKeyCreateResultDto, ApiKeyDto, UserRole } from '@archipelago/shared';
import { ApiKeyEntity } from '../../database/entities';
import { OperationLogsService } from '../operation-logs/operation-logs.service';
import { generateApiKey, hashApiKey, isApiKey } from './api-key.util';

export interface CreateApiKeyInput {
  name: string;
  role: UserRole;
  expiresInDays?: number | null;
  createdBy?: string;
}

export interface ApiKeyIdentity {
  id: number;
  name: string;
  role: UserRole;
}

@Injectable()
export class ApiKeysService {
  constructor(
    @InjectRepository(ApiKeyEntity) private readonly repo: Repository<ApiKeyEntity>,
    private readonly operationLogs: OperationLogsService,
  ) {}

  async list(): Promise<ApiKeyDto[]> {
    const rows = await this.repo.find({ order: { id: 'DESC' } });
    return rows.map((row) => this.toDto(row));
  }

  async create(input: CreateApiKeyInput): Promise<ApiKeyCreateResultDto> {
    const name = String(input.name ?? '').trim();
    if (!name) throw new BadRequestException('请填写 API Key 名称');
    if (name.length > 80) throw new BadRequestException('API Key 名称不能超过 80 个字符');
    const expiresAt = this.resolveExpiry(input.expiresInDays);
    const generated = generateApiKey();
    const saved = await this.repo.save(
      this.repo.create({
        name,
        keyPrefix: generated.keyPrefix,
        keyHash: generated.keyHash,
        role: input.role,
        isActive: true,
        lastUsedAt: null,
        expiresAt,
        createdBy: input.createdBy ?? '',
      }),
    );
    await this.operationLogs.record({
      actor: input.createdBy || 'system',
      actorRole: 'admin',
      action: 'api-key.create',
      target: `api-key:${saved.id}`,
      outcome: 'ok',
      detail: { name, role: input.role, keyPrefix: generated.keyPrefix, expiresAt: expiresAt ? expiresAt.toISOString() : null },
    });
    return { apiKey: generated.apiKey, record: this.toDto(saved) };
  }

  /** 轮换：同一把 Key 记录换发新密钥，旧密钥立即失效 */
  async rotate(id: number, actor = ''): Promise<ApiKeyCreateResultDto> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('API Key 不存在');
    const generated = generateApiKey();
    entity.keyPrefix = generated.keyPrefix;
    entity.keyHash = generated.keyHash;
    entity.isActive = true;
    // 轮换即重新签发：原 Key 若已过期则清除过期时间，避免换发出一把「出生即过期」的死 Key
    if (entity.expiresAt && entity.expiresAt.getTime() <= Date.now()) entity.expiresAt = null;
    const saved = await this.repo.save(entity);
    await this.operationLogs.record({
      actor: actor || 'system',
      actorRole: 'admin',
      action: 'api-key.rotate',
      target: `api-key:${saved.id}`,
      outcome: 'ok',
      detail: { name: saved.name, keyPrefix: generated.keyPrefix },
    });
    return { apiKey: generated.apiKey, record: this.toDto(saved) };
  }

  async revoke(id: number, actor = ''): Promise<ApiKeyDto> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('API Key 不存在');
    entity.isActive = false;
    const saved = await this.repo.save(entity);
    await this.operationLogs.record({
      actor: actor || 'system',
      actorRole: 'admin',
      action: 'api-key.revoke',
      target: `api-key:${saved.id}`,
      outcome: 'ok',
      detail: { name: saved.name, keyPrefix: saved.keyPrefix },
    });
    return this.toDto(saved);
  }

  /** 校验明文 Key：返回身份信息或 null（无效 / 已停用 / 已过期） */
  async authenticate(token: string): Promise<ApiKeyIdentity | null> {
    if (!isApiKey(token)) return null;
    const entity = await this.repo.findOne({ where: { keyHash: hashApiKey(token) } });
    if (!entity || !entity.isActive) return null;
    if (entity.expiresAt && entity.expiresAt.getTime() < Date.now()) return null;
    if (!entity.lastUsedAt || Date.now() - entity.lastUsedAt.getTime() > 60_000) {
      entity.lastUsedAt = new Date();
      void this.repo.save(entity).catch(() => undefined);
    }
    return { id: entity.id, name: entity.name, role: entity.role };
  }

  private resolveExpiry(expiresInDays?: number | null): Date | null {
    if (expiresInDays === undefined || expiresInDays === null) return null;
    if (!Number.isFinite(expiresInDays) || expiresInDays < 1 || expiresInDays > 3650) {
      throw new BadRequestException('有效期需在 1–3650 天之间（不填则永不过期）');
    }
    return new Date(Date.now() + Math.floor(expiresInDays) * 24 * 3600 * 1000);
  }

  private toDto(entity: ApiKeyEntity): ApiKeyDto {
    const expired = Boolean(entity.expiresAt && entity.expiresAt.getTime() < Date.now());
    return {
      id: entity.id,
      name: entity.name,
      keyPrefix: entity.keyPrefix,
      role: entity.role,
      isActive: entity.isActive && !expired,
      lastUsedAt: entity.lastUsedAt ? entity.lastUsedAt.toISOString() : null,
      expiresAt: entity.expiresAt ? entity.expiresAt.toISOString() : null,
      createdBy: entity.createdBy,
      createdAt: entity.createdAt ? entity.createdAt.toISOString() : new Date().toISOString(),
    };
  }
}
