import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { DATA_SOURCE_KINDS, type InstanceDetailDto, type InstanceDto, type Paginated } from '@archipelago/shared';
import {
  AuditLogEntity,
  ClassPlanClassEntity,
  ClassPlanEntity,
  CommandResultEntity,
  ConfigUploadEntity,
  DistributionSetEntity,
  InstanceEntity,
  InstanceFileOverrideEntity,
  InstanceGroupEntity,
  InstanceVersionEntity,
  SubjectEntity,
  TimeLayoutEntity,
  TimeLayoutItemEntity,
} from '../../database/entities';
import { SessionRegistry } from '../session/session-registry.service';
import { VersionsService } from '../versions/versions.service';
import { ResolutionService } from '../resolution/resolution.service';
import { EventsService } from '../../common/events/events.service';
import { SettingsService } from '../settings/settings.service';

export interface RegisterInput {
  cuid: string;
  clientId: string;
  mac: string;
  remoteAddress: string;
}

export interface ListQuery {
  search?: string;
  groupId?: number;
  status?: 'online' | 'offline';
  page: number;
  pageSize: number;
}

@Injectable()
export class InstancesService {
  private readonly logger = new Logger(InstancesService.name);

  constructor(
    @InjectRepository(InstanceEntity) private readonly repo: Repository<InstanceEntity>,
    @InjectRepository(InstanceGroupEntity) private readonly groups: Repository<InstanceGroupEntity>,
    private readonly sessions: SessionRegistry,
    private readonly versions: VersionsService,
    private readonly resolution: ResolutionService,
    private readonly events: EventsService,
    private readonly settings: SettingsService,
    private readonly dataSource: DataSource,
  ) {}

  findByCuid(cuid: string): Promise<InstanceEntity | null> {
    return this.repo.findOne({ where: { cuid } });
  }

  async findByIdOrFail(id: number): Promise<InstanceEntity> {
    const instance = await this.repo.findOne({ where: { id } });
    if (!instance) throw new NotFoundException('实例不存在');
    return instance;
  }

  /* ---------- gRPC 注册 ---------- */

  async register(input: RegisterInput): Promise<{ alreadyRegistered: boolean; instance: InstanceEntity }> {
    const existing = await this.findByCuid(input.cuid);
    if (existing) {
      let dirty = false;
      if (!existing.mac && input.mac) {
        existing.mac = input.mac;
        dirty = true;
      }
      if (!existing.clientId && input.clientId) {
        existing.clientId = input.clientId;
        dirty = true;
      }
      existing.lastSeenAt = new Date();
      existing.remoteAddress = input.remoteAddress || existing.remoteAddress;
      const saved = await this.repo.save(existing);
      await this.versions.ensureInitialized([saved.id]);
      if (dirty) this.events.publish({ type: 'instance.updated', instance: await this.toDto(saved) });
      return { alreadyRegistered: true, instance: saved };
    }

    const allowUnregistered = await this.settings.isUnregisteredAllowed();
    if (!allowUnregistered) {
      // 仅允许管理员预登记过的实例（按 clientId 匹配待注册记录）
      const pending = input.clientId
        ? await this.repo.findOne({ where: { clientId: input.clientId } })
        : null;
      if (!pending || !pending.cuid.startsWith('pending:')) {
        throw new Error('当前集控服务器不允许未登记的客户端加入');
      }
      pending.cuid = input.cuid;
      pending.mac = input.mac;
      pending.lastSeenAt = new Date();
      pending.remoteAddress = input.remoteAddress;
      const bound = await this.repo.save(pending);
      await this.versions.ensureInitialized([bound.id]);
      this.logger.log(`预登记实例 ${bound.clientId} 已绑定 cuid=${input.cuid}`);
      this.events.publish({ type: 'instance.registered', instance: await this.toDto(bound) });
      return { alreadyRegistered: false, instance: bound };
    }

    const created = await this.repo.save(
      this.repo.create({
        cuid: input.cuid,
        clientId: input.clientId,
        name: input.clientId || `实例 ${input.cuid.slice(0, 8)}`,
        mac: input.mac,
        note: '',
        groupId: null,
        lastSeenAt: new Date(),
        remoteAddress: input.remoteAddress,
      }),
    );
    await this.versions.ensureInitialized([created.id]);
    this.logger.log(`新实例加入集控：${created.cuid}（clientId=${input.clientId || '空'}）`);
    this.events.publish({ type: 'instance.registered', instance: await this.toDto(created) });
    return { alreadyRegistered: false, instance: created };
  }

  async markOnline(cuid: string, remoteAddress: string): Promise<void> {
    const instance = await this.findByCuid(cuid);
    if (!instance) return;
    instance.lastSeenAt = new Date();
    instance.remoteAddress = remoteAddress || instance.remoteAddress;
    const saved = await this.repo.save(instance);
    this.events.publish({ type: 'instance.online', instance: await this.toDto(saved) });
  }

  async markOffline(cuid: string): Promise<void> {
    const instance = await this.findByCuid(cuid);
    if (!instance) return;
    instance.lastSeenAt = new Date();
    const saved = await this.repo.save(instance);
    this.events.publish({ type: 'instance.offline', instance: await this.toDto(saved) });
  }

  /* ---------- 管理后台 ---------- */

  async list(query: ListQuery): Promise<Paginated<InstanceDto>> {
    const qb = this.repo.createQueryBuilder('i').leftJoin('instance_groups', 'g', 'g.id = i.groupId');
    if (query.search) {
      qb.andWhere('(i.name LIKE :q OR i.cuid LIKE :q OR i.clientId LIKE :q OR i.mac LIKE :q)', {
        q: `%${query.search}%`,
      });
    }
    if (query.groupId !== undefined && Number.isFinite(query.groupId)) {
      qb.andWhere('i.groupId = :groupId', { groupId: query.groupId });
    }
    if (query.status) {
      const online = this.sessions.onlineCuids();
      if (query.status === 'online') {
        if (online.length === 0) return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
        qb.andWhere('i.cuid IN (:...online)', { online });
      } else if (online.length > 0) {
        qb.andWhere('i.cuid NOT IN (:...online)', { online });
      }
    }

    const total = await qb.getCount();
    const rows = await qb
      .orderBy('i.registeredAt', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getMany();

    const items = await Promise.all(rows.map((row) => this.toDto(row)));
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async detail(id: number): Promise<InstanceDetailDto> {
    const instance = await this.findByIdOrFail(id);
    const base = await this.toDto(instance);
    const sessions = this.sessions
      .list()
      .filter((s) => s.cuid === instance.cuid)
      .map((s) => ({
        sessionId: s.sessionId,
        connectedAt: new Date(s.connectedAt ?? s.createdAt).toISOString(),
        remoteAddress: s.remoteAddress,
        lastPingAt: s.lastPingAt ? new Date(s.lastPingAt).toISOString() : null,
      }));
    return { ...base, sessions, effective: await this.resolution.describeEffective(instance) };
  }

  /** 预登记实例（客户端首次加入时按 clientId 绑定 cuid） */
  async create(input: { clientId: string; name?: string; groupId?: number | null; note?: string }): Promise<InstanceDto> {
    if (!input.clientId?.trim()) throw new BadRequestException('clientId 不能为空');
    if (input.groupId !== undefined && input.groupId !== null) await this.assertGroup(input.groupId);
    const instance = await this.repo.save(
      this.repo.create({
        cuid: `pending:${randomUUID()}`,
        clientId: input.clientId.trim(),
        name: input.name?.trim() || input.clientId.trim(),
        mac: '',
        note: input.note?.trim() ?? '',
        groupId: input.groupId ?? null,
        lastSeenAt: null,
        remoteAddress: null,
      }),
    );
    await this.versions.ensureInitialized([instance.id]);
    const dto = await this.toDto(instance);
    this.events.publish({ type: 'instance.registered', instance: dto });
    return dto;
  }

  async update(
    id: number,
    patch: { name?: string; note?: string; groupId?: number | null; clientId?: string },
  ): Promise<InstanceDto> {
    const instance = await this.findByIdOrFail(id);
    if (patch.name !== undefined) instance.name = patch.name.trim() || instance.name;
    if (patch.note !== undefined) instance.note = patch.note;
    if (patch.clientId !== undefined) instance.clientId = patch.clientId.trim();
    const previousGroupId = instance.groupId ?? null;
    if (patch.groupId !== undefined) {
      if (patch.groupId !== null) await this.assertGroup(patch.groupId);
      instance.groupId = patch.groupId ?? null;
    }
    const saved = await this.repo.save(instance);
    const groupChanged = (saved.groupId ?? null) !== previousGroupId;
    if (groupChanged) {
      // 分组变化会改变档案并集与分发集合的解析结果：7 类数据源全部递增版本并向在线客户端推送 DataUpdated
      await this.versions.bump([saved.id], [...DATA_SOURCE_KINDS]);
    }
    const dto = await this.toDto(saved);
    this.events.publish({ type: 'instance.updated', instance: dto });
    return dto;
  }

  async remove(id: number): Promise<void> {
    const instance = await this.findByIdOrFail(id);
    this.sessions.destroy(instance.cuid, '实例被删除');
    // 清理该实例的全部关联记录，避免删除后残留孤儿数据（审计 / 上传 / 版本 / 覆盖文件 / 命令投递结果）
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(CommandResultEntity, { instanceId: id });
      await manager.delete(AuditLogEntity, { instanceId: id });
      await manager.delete(ConfigUploadEntity, { instanceId: id });
      await manager.delete(InstanceFileOverrideEntity, { instanceId: id });
      await manager.delete(InstanceVersionEntity, { instanceId: id });
      await manager.delete(InstanceEntity, { id });
    });
  }

  async removeByCuid(cuid: string): Promise<void> {
    const instance = await this.findByCuid(cuid);
    if (instance) await this.remove(instance.id);
  }

  private async assertGroup(groupId: number): Promise<void> {
    const group = await this.groups.findOne({ where: { id: groupId } });
    if (!group) throw new BadRequestException('指定的分组不存在');
  }

  async groupMap(): Promise<Map<number, InstanceGroupEntity>> {
    const groups = await this.groups.find();
    return new Map(groups.map((g) => [g.id, g]));
  }

  async toDto(instance: InstanceEntity, group?: InstanceGroupEntity | null): Promise<InstanceDto> {
    const resolvedGroup =
      group !== undefined
        ? group
        : instance.groupId !== null && instance.groupId !== undefined
          ? await this.groups.findOne({ where: { id: instance.groupId } })
          : null;
    const [versions, effectiveCounts] = await Promise.all([
      this.versions.getVersions(instance.id),
      this.resolution.effectiveCounts(instance),
    ]);
    return {
      id: instance.id,
      cuid: instance.cuid,
      clientId: instance.clientId,
      name: instance.name || instance.clientId || instance.cuid,
      mac: instance.mac,
      groupId: instance.groupId,
      groupName: resolvedGroup?.name ?? null,
      groupColor: resolvedGroup?.color ?? null,
      online: this.sessions.isOnline(instance.cuid),
      lastSeenAt: instance.lastSeenAt ? instance.lastSeenAt.toISOString() : null,
      registeredAt: instance.registeredAt?.toISOString() ?? new Date().toISOString(),
      remoteAddress: instance.remoteAddress,
      note: instance.note,
      versions,
      effectiveCounts,
    };
  }

  /* ---------- 分组 ---------- */

  async listGroups() {
    const [groups, instances] = await Promise.all([this.groups.find({ order: { sortOrder: 'ASC', id: 'ASC' } }), this.repo.find()]);
    const counts = new Map<number, number>();
    for (const instance of instances) {
      if (instance.groupId !== null) counts.set(instance.groupId, (counts.get(instance.groupId) ?? 0) + 1);
    }
    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      color: g.color,
      sortOrder: g.sortOrder,
      instanceCount: counts.get(g.id) ?? 0,
      createdAt: g.createdAt.toISOString(),
    }));
  }

  async createGroup(input: { name: string; description?: string; color?: string; sortOrder?: number }) {
    if (!input.name?.trim()) throw new BadRequestException('分组名称不能为空');
    const group = await this.groups.save(
      this.groups.create({
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
        color: input.color || '#3D5AFE',
        sortOrder: input.sortOrder ?? 0,
      }),
    );
    return { id: group.id, name: group.name, description: group.description, color: group.color, sortOrder: group.sortOrder, instanceCount: 0, createdAt: group.createdAt.toISOString() };
  }

  async updateGroup(id: number, patch: { name?: string; description?: string; color?: string; sortOrder?: number }) {
    const group = await this.groups.findOne({ where: { id } });
    if (!group) throw new NotFoundException('分组不存在');
    if (patch.name !== undefined) group.name = patch.name.trim() || group.name;
    if (patch.description !== undefined) group.description = patch.description;
    if (patch.color !== undefined) group.color = patch.color;
    if (patch.sortOrder !== undefined) group.sortOrder = patch.sortOrder;
    const saved = await this.groups.save(group);
    const instanceCount = await this.repo.count({ where: { groupId: id } });
    return { id: saved.id, name: saved.name, description: saved.description, color: saved.color, sortOrder: saved.sortOrder, instanceCount, createdAt: saved.createdAt.toISOString() };
  }

  async removeGroup(id: number): Promise<void> {
    const group = await this.groups.findOne({ where: { id } });
    if (!group) throw new NotFoundException('分组不存在');
    const grouped = await this.repo.find({ where: { groupId: id } });
    const instanceIds = grouped.map((item) => item.id);
    const scopeId = String(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.update(InstanceEntity, { groupId: id }, { groupId: null });
      // 清理该分组范围的档案对象与分发集合（子表显式删除，保证 MySQL / SQLite 行为一致）
      const layouts = await manager.find(TimeLayoutEntity, { where: { scopeType: 'group', scopeId } });
      if (layouts.length > 0) {
        const layoutIds = layouts.map((item) => item.id);
        await manager.delete(TimeLayoutItemEntity, { layoutId: In(layoutIds) });
        await manager.delete(TimeLayoutEntity, { id: In(layoutIds) });
      }
      const plans = await manager.find(ClassPlanEntity, { where: { scopeType: 'group', scopeId } });
      if (plans.length > 0) {
        const planIds = plans.map((item) => item.id);
        await manager.delete(ClassPlanClassEntity, { classPlanId: In(planIds) });
        await manager.delete(ClassPlanEntity, { id: In(planIds) });
      }
      await manager.delete(SubjectEntity, { scopeType: 'group', scopeId });
      await manager.delete(DistributionSetEntity, { scopeType: 'group', scopeId });
      await manager.delete(InstanceGroupEntity, { id });
    });
    if (instanceIds.length > 0) {
      // 组内实例回到未分组：生效配置变化，7 类数据源全部递增版本并推送 DataUpdated
      await this.versions.bump(instanceIds, [...DATA_SOURCE_KINDS]);
    }
  }

  async instancesInGroup(groupId: number): Promise<InstanceEntity[]> {
    return this.repo.find({ where: { groupId } });
  }

  async all(): Promise<InstanceEntity[]> {
    return this.repo.find();
  }

  async stats(): Promise<{ total: number; online: number; offline: number; groups: number }> {
    const [total, groups] = await Promise.all([this.repo.count(), this.groups.count()]);
    const online = this.sessions.onlineCuids().length;
    return { total, online, offline: Math.max(total - online, 0), groups };
  }
}
