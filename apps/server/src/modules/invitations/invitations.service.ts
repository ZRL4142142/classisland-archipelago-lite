import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import type { InvitationCreateRequest, InvitationDto, InvitationInfoDto, InvitationStatus, UserRole } from '@archipelago/shared';
import { InvitationEntity } from '../../database/entities';
import { OperationLogsService } from '../operation-logs/operation-logs.service';
import { SettingsService } from '../settings/settings.service';

const DEFAULT_EXPIRES_HOURS = 72;
const MAX_EXPIRES_HOURS = 720;

@Injectable()
export class InvitationsService {
  constructor(
    @InjectRepository(InvitationEntity) private readonly repo: Repository<InvitationEntity>,
    private readonly operationLogs: OperationLogsService,
    private readonly settings: SettingsService,
  ) {}

  async list(): Promise<InvitationDto[]> {
    const rows = await this.repo.find({ order: { id: 'DESC' } });
    return rows.map((row) => this.toDto(row));
  }

  async create(input: InvitationCreateRequest & { createdBy?: string }): Promise<InvitationDto> {
    const role: UserRole = input.role;
    if (!role) throw new BadRequestException('请选择成员角色');
    let expiresInHours = input.expiresInHours ?? DEFAULT_EXPIRES_HOURS;
    if (!Number.isFinite(expiresInHours) || expiresInHours < 1 || expiresInHours > MAX_EXPIRES_HOURS) {
      throw new BadRequestException(`有效期需在 1–${MAX_EXPIRES_HOURS} 小时之间`);
    }
    expiresInHours = Math.floor(expiresInHours);
    const token = randomBytes(24).toString('hex');
    const saved = await this.repo.save(
      this.repo.create({
        token,
        role,
        note: String(input.note ?? '').trim().slice(0, 128),
        createdBy: input.createdBy ?? '',
        expiresAt: new Date(Date.now() + expiresInHours * 3600 * 1000),
        usedAt: null,
        usedByUserId: null,
        usedByUsername: null,
      }),
    );
    await this.operationLogs.record({
      actor: input.createdBy || 'system',
      actorRole: 'admin',
      action: 'invitation.create',
      target: `invitation:${saved.id}`,
      outcome: 'ok',
      detail: { role, note: saved.note, expiresAt: saved.expiresAt ? saved.expiresAt.toISOString() : null },
    });
    return this.toDto(saved);
  }

  async revoke(id: number, actor = ''): Promise<{ success: boolean }> {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('邀请链接不存在');
    if (entity.usedAt) throw new BadRequestException('该邀请已被使用，无法撤销');
    await this.repo.remove(entity);
    await this.operationLogs.record({
      actor: actor || 'system',
      actorRole: 'admin',
      action: 'invitation.revoke',
      target: `invitation:${id}`,
      outcome: 'ok',
      detail: { role: entity.role },
    });
    return { success: true };
  }

  findByToken(token: string): Promise<InvitationEntity | null> {
    const trimmed = String(token ?? '').trim();
    if (!trimmed) return Promise.resolve(null);
    return this.repo.findOne({ where: { token: trimmed } });
  }

  statusOf(entity: InvitationEntity, now = Date.now()): InvitationStatus {
    if (entity.usedAt) return 'used';
    if (entity.expiresAt && entity.expiresAt.getTime() < now) return 'expired';
    return 'active';
  }

  async describe(token: string): Promise<InvitationInfoDto> {
    const organizationName = await this.settings.getOrganizationName();
    const entity = await this.findByToken(token);
    if (!entity) {
      return { organizationName, role: 'viewer', note: '', expiresAt: null, valid: false, reason: '邀请链接无效或已被撤销' };
    }
    const status = this.statusOf(entity);
    if (status === 'used') {
      return { organizationName, role: entity.role, note: entity.note, expiresAt: null, valid: false, reason: '邀请链接已被使用' };
    }
    if (status === 'expired') {
      return { organizationName, role: entity.role, note: entity.note, expiresAt: entity.expiresAt ? entity.expiresAt.toISOString() : null, valid: false, reason: '邀请链接已过期，请联系管理员重新生成' };
    }
    return {
      organizationName,
      role: entity.role,
      note: entity.note,
      expiresAt: entity.expiresAt ? entity.expiresAt.toISOString() : null,
      valid: true,
      reason: null,
    };
  }

  async markUsed(entity: InvitationEntity, user: { id: number; username: string }): Promise<void> {
    entity.usedAt = new Date();
    entity.usedByUserId = user.id;
    entity.usedByUsername = user.username;
    await this.repo.save(entity);
  }

  /**
   * 原子占用邀请：条件 UPDATE（usedAt IS NULL），并发请求只有一个能占用成功。
   * 注册流程使用它替代「先查后写」，避免同一邀请被并发注册多次使用。
   */
  async claim(entity: InvitationEntity, username: string): Promise<boolean> {
    const result = await this.repo
      .createQueryBuilder()
      .update(InvitationEntity)
      .set({ usedAt: new Date(), usedByUsername: username })
      .where('id = :id', { id: entity.id })
      .andWhere('usedAt IS NULL')
      .execute();
    return (result.affected ?? 0) === 1;
  }

  /** 占用后回填注册用户 ID */
  async setClaimedUser(id: number, userId: number): Promise<void> {
    await this.repo.update({ id }, { usedByUserId: userId });
  }

  /** 注册失败时释放占用（恢复为未使用，允许重新注册） */
  async releaseClaim(id: number): Promise<void> {
    await this.repo.update({ id }, { usedAt: null, usedByUserId: null, usedByUsername: null });
  }

  private toDto(entity: InvitationEntity): InvitationDto {
    return {
      id: entity.id,
      token: entity.token,
      role: entity.role,
      note: entity.note,
      status: this.statusOf(entity),
      createdBy: entity.createdBy,
      createdAt: entity.createdAt ? entity.createdAt.toISOString() : new Date().toISOString(),
      expiresAt: entity.expiresAt ? entity.expiresAt.toISOString() : null,
      usedAt: entity.usedAt ? entity.usedAt.toISOString() : null,
      usedByUsername: entity.usedByUsername,
    };
  }
}
