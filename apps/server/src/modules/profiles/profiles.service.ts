import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import type {
  CiClassPlan,
  CiProfile,
  CiSubject,
  CiTimeLayout,
  ClassPlanDto,
  ScopeType,
  SubjectDto,
  TimeLayoutDto,
  TimeLayoutItemDto,
} from '@archipelago/shared';
import {
  ClassPlanClassEntity,
  ClassPlanEntity,
  InstanceEntity,
  SubjectEntity,
  TimeLayoutEntity,
  TimeLayoutItemEntity,
} from '../../database/entities';
import { ResolutionService } from '../resolution/resolution.service';
import { VersionsService } from '../versions/versions.service';

export type ProfileKind = 'subjects' | 'timelayouts' | 'classplans';

export interface SubjectInput {
  id?: string;
  name: string;
  initial?: string;
  teacherName?: string;
  isOutDoor?: boolean;
  scopeType?: ScopeType;
  scopeId?: string | null;
  attachedObjects?: Record<string, unknown>;
}

export interface TimeLayoutInput {
  id?: string;
  name: string;
  scopeType?: ScopeType;
  scopeId?: string | null;
  items?: TimeLayoutItemDto[];
  attachedObjects?: Record<string, unknown>;
}

export interface ClassPlanInput {
  id?: string;
  name: string;
  scopeType?: ScopeType;
  scopeId?: string | null;
  timeLayoutId: string;
  timeRule?: { weekDay?: number; weekCountDiv?: number; weekCountDivTotal?: number };
  classes?: Array<{ subjectId: string; isChangedClass?: boolean; isEnabled?: boolean }>;
  isEnabled?: boolean;
  attachedObjects?: Record<string, unknown>;
}

function normalizeTime(value: string, field: string): string {
  const raw = String(value ?? '').trim();
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(raw);
  if (!match) throw new BadRequestException(`${field} 格式应为 HH:mm 或 HH:mm:ss，当前为 "${raw}"`);
  return `${match[1].padStart(2, '0')}:${match[2]}:${match[3] ?? '00'}`;
}

function normalizeScope(scopeType?: ScopeType, scopeId?: string | null): { scopeType: ScopeType; scopeId: string | null } {
  const type: ScopeType = scopeType ?? 'global';
  if (!['global', 'group', 'instance'].includes(type)) throw new BadRequestException('scopeType 只能是 global / group / instance');
  if (type === 'global') return { scopeType: type, scopeId: null };
  if (!scopeId) throw new BadRequestException('指定分组或实例范围时必须提供 scopeId');
  return { scopeType: type, scopeId: String(scopeId) };
}

@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(
    @InjectRepository(SubjectEntity) private readonly subjects: Repository<SubjectEntity>,
    @InjectRepository(TimeLayoutEntity) private readonly layouts: Repository<TimeLayoutEntity>,
    @InjectRepository(TimeLayoutItemEntity) private readonly layoutItems: Repository<TimeLayoutItemEntity>,
    @InjectRepository(ClassPlanEntity) private readonly plans: Repository<ClassPlanEntity>,
    @InjectRepository(ClassPlanClassEntity) private readonly planClasses: Repository<ClassPlanClassEntity>,
    @InjectRepository(InstanceEntity) private readonly instances: Repository<InstanceEntity>,
    private readonly resolution: ResolutionService,
    private readonly versions: VersionsService,
  ) {}

  /* ================= 科目 ================= */

  async listSubjects(filter: { scopeType?: ScopeType; scopeId?: string; search?: string }): Promise<SubjectDto[]> {
    const qb = this.subjects.createQueryBuilder('s');
    if (filter.scopeType) qb.andWhere('s.scopeType = :scopeType', { scopeType: filter.scopeType });
    if (filter.scopeId) qb.andWhere('s.scopeId = :scopeId', { scopeId: filter.scopeId });
    if (filter.search) qb.andWhere('(s.name LIKE :q OR s.teacherName LIKE :q)', { q: `%${filter.search}%` });
    const rows = await qb.orderBy('s.name', 'ASC').getMany();
    return rows.map((row) => this.subjectToDto(row));
  }

  private subjectToDto(row: SubjectEntity): SubjectDto {
    return {
      id: row.id,
      name: row.name,
      initial: row.initial,
      teacherName: row.teacherName,
      isOutDoor: row.isOutDoor,
      scopeType: row.scopeType,
      scopeId: row.scopeId,
      attachedObjects: row.attachedObjects ?? {},
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createSubject(input: SubjectInput): Promise<SubjectDto> {
    if (!input.name?.trim()) throw new BadRequestException('科目名称不能为空');
    const scope = normalizeScope(input.scopeType, input.scopeId);
    const entity = this.subjects.create({
      id: input.id || randomUUID(),
      name: input.name.trim(),
      initial: input.initial?.trim() || input.name.trim().slice(0, 1),
      teacherName: input.teacherName?.trim() ?? '',
      isOutDoor: input.isOutDoor ?? false,
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      attachedObjects: input.attachedObjects ?? {},
    });
    const saved = await this.subjects.save(entity);
    await this.bumpForScope(scope.scopeType, scope.scopeId, ['subjects']);
    return this.subjectToDto(saved);
  }

  async updateSubject(id: string, patch: Partial<SubjectInput>): Promise<SubjectDto> {
    const entity = await this.subjects.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('科目不存在');
    const oldScope = { scopeType: entity.scopeType, scopeId: entity.scopeId };
    if (patch.name !== undefined) entity.name = patch.name.trim() || entity.name;
    if (patch.initial !== undefined) entity.initial = patch.initial.trim();
    if (patch.teacherName !== undefined) entity.teacherName = patch.teacherName.trim();
    if (patch.isOutDoor !== undefined) entity.isOutDoor = patch.isOutDoor;
    if (patch.attachedObjects !== undefined) entity.attachedObjects = patch.attachedObjects;
    if (patch.scopeType !== undefined || patch.scopeId !== undefined) {
      const scope = normalizeScope(patch.scopeType ?? entity.scopeType, patch.scopeId ?? entity.scopeId);
      entity.scopeType = scope.scopeType;
      entity.scopeId = scope.scopeId;
    }
    const saved = await this.subjects.save(entity);
    await this.bumpForScopes([oldScope, { scopeType: saved.scopeType, scopeId: saved.scopeId }], ['subjects']);
    return this.subjectToDto(saved);
  }

  async removeSubject(id: string): Promise<void> {
    const entity = await this.subjects.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('科目不存在');
    await this.subjects.remove(entity);
    await this.bumpForScope(entity.scopeType, entity.scopeId, ['subjects']);
  }

  /* ================= 时间表 ================= */

  async listTimeLayouts(filter: { scopeType?: ScopeType; scopeId?: string; search?: string }): Promise<TimeLayoutDto[]> {
    const qb = this.layouts.createQueryBuilder('t').leftJoinAndSelect('t.items', 'items');
    if (filter.scopeType) qb.andWhere('t.scopeType = :scopeType', { scopeType: filter.scopeType });
    if (filter.scopeId) qb.andWhere('t.scopeId = :scopeId', { scopeId: filter.scopeId });
    if (filter.search) qb.andWhere('t.name LIKE :q', { q: `%${filter.search}%` });
    const rows = await qb.orderBy('t.name', 'ASC').addOrderBy('items.sortOrder', 'ASC').getMany();
    return rows.map((row) => this.layoutToDto(row));
  }

  private layoutToDto(row: TimeLayoutEntity): TimeLayoutDto {
    const items = [...(row.items ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
    return {
      id: row.id,
      name: row.name,
      scopeType: row.scopeType,
      scopeId: row.scopeId,
      items: items.map((item) => ({
        startTime: item.startTime,
        endTime: item.endTime,
        timeType: item.timeType,
        isHideDefault: item.isHideDefault,
        defaultClassId: item.defaultClassId,
        breakName: item.breakName,
      })),
      attachedObjects: row.attachedObjects ?? {},
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private normalizeItems(items: TimeLayoutItemDto[] | undefined): Omit<TimeLayoutItemEntity, 'id' | 'layout' | 'layoutId'>[] {
    return (items ?? []).map((item, index) => {
      const timeType = Number(item.timeType ?? 0);
      if (![0, 1, 2, 3].includes(timeType)) throw new BadRequestException(`第 ${index + 1} 个时间点的时间类型无效`);
      const startTime = normalizeTime(item.startTime, `第 ${index + 1} 个时间点的开始时间`);
      const endTime = timeType === 2 || timeType === 3 ? startTime : normalizeTime(item.endTime, `第 ${index + 1} 个时间点的结束时间`);
      return {
        sortOrder: index,
        startTime,
        endTime,
        timeType,
        isHideDefault: Boolean(item.isHideDefault),
        defaultClassId: item.defaultClassId ?? '',
        breakName: item.breakName ?? '',
      };
    });
  }

  async createTimeLayout(input: TimeLayoutInput): Promise<TimeLayoutDto> {
    if (!input.name?.trim()) throw new BadRequestException('时间表名称不能为空');
    const scope = normalizeScope(input.scopeType, input.scopeId);
    const entity = await this.layouts.save(
      this.layouts.create({
        id: input.id || randomUUID(),
        name: input.name.trim(),
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
        attachedObjects: input.attachedObjects ?? {},
      }),
    );
    const items = this.normalizeItems(input.items);
    if (items.length > 0) {
      await this.layoutItems.save(items.map((item) => this.layoutItems.create({ ...item, layoutId: entity.id })));
    }
    await this.bumpForScope(scope.scopeType, scope.scopeId, ['timelayouts']);
    return this.layoutToDto(await this.loadLayout(entity.id));
  }

  async updateTimeLayout(id: string, patch: Partial<TimeLayoutInput>): Promise<TimeLayoutDto> {
    const entity = await this.layouts.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('时间表不存在');
    const oldScope = { scopeType: entity.scopeType, scopeId: entity.scopeId };
    if (patch.name !== undefined) entity.name = patch.name.trim() || entity.name;
    if (patch.attachedObjects !== undefined) entity.attachedObjects = patch.attachedObjects;
    if (patch.scopeType !== undefined || patch.scopeId !== undefined) {
      const scope = normalizeScope(patch.scopeType ?? entity.scopeType, patch.scopeId ?? entity.scopeId);
      entity.scopeType = scope.scopeType;
      entity.scopeId = scope.scopeId;
    }
    await this.layouts.save(entity);
    if (patch.items !== undefined) {
      await this.layoutItems.delete({ layoutId: id });
      const items = this.normalizeItems(patch.items);
      if (items.length > 0) {
        await this.layoutItems.save(items.map((item) => this.layoutItems.create({ ...item, layoutId: id })));
      }
    }
    await this.bumpForScopes([oldScope, { scopeType: entity.scopeType, scopeId: entity.scopeId }], ['timelayouts']);
    return this.layoutToDto(await this.loadLayout(id));
  }

  async removeTimeLayout(id: string): Promise<void> {
    const entity = await this.layouts.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('时间表不存在');
    const usedBy = await this.plans.count({ where: { timeLayoutId: id } });
    if (usedBy > 0) throw new BadRequestException(`仍有 ${usedBy} 个课表在使用该时间表，请先修改或删除这些课表`);
    await this.layoutItems.delete({ layoutId: id });
    await this.layouts.remove(entity);
    await this.bumpForScope(entity.scopeType, entity.scopeId, ['timelayouts']);
  }

  private async loadLayout(id: string): Promise<TimeLayoutEntity> {
    const layout = await this.layouts.findOne({ where: { id }, relations: { items: true } });
    if (!layout) throw new NotFoundException('时间表不存在');
    return layout;
  }

  /* ================= 课表 ================= */

  async listClassPlans(filter: { scopeType?: ScopeType; scopeId?: string; search?: string }): Promise<ClassPlanDto[]> {
    const qb = this.plans.createQueryBuilder('c').leftJoinAndSelect('c.classes', 'classes');
    if (filter.scopeType) qb.andWhere('c.scopeType = :scopeType', { scopeType: filter.scopeType });
    if (filter.scopeId) qb.andWhere('c.scopeId = :scopeId', { scopeId: filter.scopeId });
    if (filter.search) qb.andWhere('c.name LIKE :q', { q: `%${filter.search}%` });
    const rows = await qb.orderBy('c.name', 'ASC').addOrderBy('classes.sortOrder', 'ASC').getMany();
    return rows.map((row) => this.planToDto(row));
  }

  private planToDto(row: ClassPlanEntity): ClassPlanDto {
    const classes = [...(row.classes ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
    return {
      id: row.id,
      name: row.name,
      scopeType: row.scopeType,
      scopeId: row.scopeId,
      timeLayoutId: row.timeLayoutId,
      timeRule: { WeekDay: row.weekDay, WeekCountDiv: row.weekCountDiv, WeekCountDivTotal: row.weekCountDivTotal },
      classes: classes.map((c) => ({ subjectId: c.subjectId, isChangedClass: c.isChangedClass, isEnabled: c.isEnabled })),
      isEnabled: row.isEnabled,
      attachedObjects: row.attachedObjects ?? {},
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private normalizeClasses(classes: ClassPlanInput['classes']) {
    return (classes ?? []).map((c, index) => ({
      sortOrder: index,
      subjectId: c.subjectId ?? '',
      isChangedClass: Boolean(c.isChangedClass),
      isEnabled: c.isEnabled ?? true,
    }));
  }

  async createClassPlan(input: ClassPlanInput): Promise<ClassPlanDto> {
    if (!input.name?.trim()) throw new BadRequestException('课表名称不能为空');
    const scope = normalizeScope(input.scopeType, input.scopeId);
    const entity = await this.plans.save(
      this.plans.create({
        id: input.id || randomUUID(),
        name: input.name.trim(),
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
        timeLayoutId: input.timeLayoutId ?? '',
        weekDay: Number(input.timeRule?.weekDay ?? 0),
        weekCountDiv: Number(input.timeRule?.weekCountDiv ?? 0),
        weekCountDivTotal: Number(input.timeRule?.weekCountDivTotal ?? 2),
        isEnabled: input.isEnabled ?? true,
        attachedObjects: input.attachedObjects ?? {},
      }),
    );
    const classes = this.normalizeClasses(input.classes);
    if (classes.length > 0) {
      await this.planClasses.save(classes.map((c) => this.planClasses.create({ ...c, classPlanId: entity.id })));
    }
    await this.bumpForScope(scope.scopeType, scope.scopeId, ['classplans']);
    return this.planToDto(await this.loadPlan(entity.id));
  }

  async updateClassPlan(id: string, patch: Partial<ClassPlanInput>): Promise<ClassPlanDto> {
    const entity = await this.plans.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('课表不存在');
    const oldScope = { scopeType: entity.scopeType, scopeId: entity.scopeId };
    if (patch.name !== undefined) entity.name = patch.name.trim() || entity.name;
    if (patch.timeLayoutId !== undefined) entity.timeLayoutId = patch.timeLayoutId;
    if (patch.isEnabled !== undefined) entity.isEnabled = patch.isEnabled;
    if (patch.attachedObjects !== undefined) entity.attachedObjects = patch.attachedObjects;
    if (patch.timeRule) {
      if (patch.timeRule.weekDay !== undefined) entity.weekDay = Number(patch.timeRule.weekDay);
      if (patch.timeRule.weekCountDiv !== undefined) entity.weekCountDiv = Number(patch.timeRule.weekCountDiv);
      if (patch.timeRule.weekCountDivTotal !== undefined) entity.weekCountDivTotal = Number(patch.timeRule.weekCountDivTotal);
    }
    if (patch.scopeType !== undefined || patch.scopeId !== undefined) {
      const scope = normalizeScope(patch.scopeType ?? entity.scopeType, patch.scopeId ?? entity.scopeId);
      entity.scopeType = scope.scopeType;
      entity.scopeId = scope.scopeId;
    }
    await this.plans.save(entity);
    if (patch.classes !== undefined) {
      await this.planClasses.delete({ classPlanId: id });
      const classes = this.normalizeClasses(patch.classes);
      if (classes.length > 0) {
        await this.planClasses.save(classes.map((c) => this.planClasses.create({ ...c, classPlanId: id })));
      }
    }
    await this.bumpForScopes([oldScope, { scopeType: entity.scopeType, scopeId: entity.scopeId }], ['classplans']);
    return this.planToDto(await this.loadPlan(id));
  }

  async removeClassPlan(id: string): Promise<void> {
    const entity = await this.plans.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('课表不存在');
    await this.planClasses.delete({ classPlanId: id });
    await this.plans.remove(entity);
    await this.bumpForScope(entity.scopeType, entity.scopeId, ['classplans']);
  }

  private async loadPlan(id: string): Promise<ClassPlanEntity> {
    const plan = await this.plans.findOne({ where: { id }, relations: { classes: true } });
    if (!plan) throw new NotFoundException('课表不存在');
    return plan;
  }

  /* ================= 导入 / 导出 / 预览 ================= */

  async importProfile(
    kind: ProfileKind,
    profile: CiProfile,
    scopeType: ScopeType = 'global',
    scopeId: string | null = null,
    replace = false,
  ): Promise<{ imported: number; replaced: number }> {
    const scope = normalizeScope(scopeType, scopeId);
    let imported = 0;
    let replaced = 0;

    if (kind === 'subjects') {
      const entries = Object.entries(profile.Subjects ?? {});
      for (const [id, subject] of entries) {
        const existing = await this.subjects.findOne({ where: { id } });
        if (existing && !replace) continue;
        const data: Partial<SubjectEntity> = {
          id,
          name: (subject as CiSubject).Name ?? '',
          initial: (subject as CiSubject).Initial ?? '',
          teacherName: (subject as CiSubject).TeacherName ?? '',
          isOutDoor: Boolean((subject as CiSubject).IsOutDoor),
          attachedObjects: ((subject as CiSubject).AttachedObjects ?? {}) as Record<string, unknown>,
          scopeType: existing && !replace ? existing.scopeType : scope.scopeType,
          scopeId: existing && !replace ? existing.scopeId : scope.scopeId,
        };
        if (existing) {
          await this.subjects.save({ ...existing, ...data });
          replaced += 1;
        } else {
          await this.subjects.save(this.subjects.create(data as SubjectEntity));
          imported += 1;
        }
      }
      await this.bumpForScope(scope.scopeType, scope.scopeId, ['subjects']);
    } else if (kind === 'timelayouts') {
      const entries = Object.entries(profile.TimeLayouts ?? {});
      for (const [id, layout] of entries) {
        const existing = await this.layouts.findOne({ where: { id } });
        if (existing && !replace) continue;
        const source = layout as CiTimeLayout;
        const items = (source.Layouts ?? []).map((item, index) => ({
          sortOrder: index,
          startTime: normalizeTime(String(item.StartTime ?? item.StartSecond ?? '00:00:00').slice(-8), '开始时间'),
          endTime: normalizeTime(String(item.EndTime ?? item.EndSecond ?? '00:00:00').slice(-8), '结束时间'),
          timeType: Number(item.TimeType ?? 0),
          isHideDefault: Boolean(item.IsHideDefault),
          defaultClassId: item.DefaultClassId ?? '',
          breakName: item.BreakName ?? '',
        }));
        const data: Partial<TimeLayoutEntity> = {
          id,
          name: source.Name ?? '导入的时间表',
          attachedObjects: (source.AttachedObjects ?? {}) as Record<string, unknown>,
          scopeType: existing && !replace ? existing.scopeType : scope.scopeType,
          scopeId: existing && !replace ? existing.scopeId : scope.scopeId,
        };
        if (existing) {
          await this.layouts.save({ ...existing, ...data });
          await this.layoutItems.delete({ layoutId: id });
          replaced += 1;
        } else {
          await this.layouts.save(this.layouts.create(data as TimeLayoutEntity));
          imported += 1;
        }
        if (items.length > 0) {
          await this.layoutItems.save(items.map((item) => this.layoutItems.create({ ...item, layoutId: id })));
        }
      }
      await this.bumpForScope(scope.scopeType, scope.scopeId, ['timelayouts']);
    } else {
      const entries = Object.entries(profile.ClassPlans ?? {});
      for (const [id, plan] of entries) {
        const existing = await this.plans.findOne({ where: { id } });
        if (existing && !replace) continue;
        const source = plan as CiClassPlan;
        const classes = (source.Classes ?? []).map((c, index) => ({
          sortOrder: index,
          subjectId: c.SubjectId ?? '',
          isChangedClass: Boolean(c.IsChangedClass),
          isEnabled: c.IsEnabled ?? true,
        }));
        const data: Partial<ClassPlanEntity> = {
          id,
          name: source.Name ?? '导入的课表',
          timeLayoutId: source.TimeLayoutId ?? '',
          weekDay: Number(source.TimeRule?.WeekDay ?? 0),
          weekCountDiv: Number(source.TimeRule?.WeekCountDiv ?? 0),
          weekCountDivTotal: Number(source.TimeRule?.WeekCountDivTotal ?? 2),
          isEnabled: source.IsEnabled ?? true,
          attachedObjects: (source.AttachedObjects ?? {}) as Record<string, unknown>,
          scopeType: existing && !replace ? existing.scopeType : scope.scopeType,
          scopeId: existing && !replace ? existing.scopeId : scope.scopeId,
        };
        if (existing) {
          await this.plans.save({ ...existing, ...data });
          await this.planClasses.delete({ classPlanId: id });
          replaced += 1;
        } else {
          await this.plans.save(this.plans.create(data as ClassPlanEntity));
          imported += 1;
        }
        if (classes.length > 0) {
          await this.planClasses.save(classes.map((c) => this.planClasses.create({ ...c, classPlanId: id })));
        }
      }
      await this.bumpForScope(scope.scopeType, scope.scopeId, ['classplans']);
    }

    this.logger.log(`导入 ${kind}：新增 ${imported}，覆盖 ${replaced}`);
    return { imported, replaced };
  }

  async exportProfile(kind: ProfileKind, ids?: string[]): Promise<CiProfile> {
    if (kind === 'subjects') {
      const rows = ids?.length ? await this.subjects.find({ where: { id: In(ids) } }) : await this.subjects.find();
      return this.resolution.buildSubjectsProfile(rows);
    }
    if (kind === 'timelayouts') {
      const rows = ids?.length
        ? await this.layouts.find({ where: { id: In(ids) }, relations: { items: true } })
        : await this.layouts.find({ relations: { items: true } });
      return this.resolution.buildTimeLayoutsProfile(rows);
    }
    const rows = ids?.length
      ? await this.plans.find({ where: { id: In(ids) }, relations: { classes: true } })
      : await this.plans.find({ relations: { classes: true } });
    return this.resolution.buildClassPlansProfile(rows);
  }

  async previewForInstance(instanceId: number, kind: ProfileKind): Promise<CiProfile> {
    const instance = await this.instances.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('实例不存在');
    if (kind === 'subjects') return this.resolution.buildSubjectsProfile(await this.resolution.effectiveSubjects(instance));
    if (kind === 'timelayouts') return this.resolution.buildTimeLayoutsProfile(await this.resolution.effectiveTimeLayouts(instance));
    return this.resolution.buildClassPlansProfile(await this.resolution.effectiveClassPlans(instance));
  }

  /* ---------- 版本递增 ---------- */

  private async bumpForScope(scopeType: ScopeType, scopeId: string | null, kinds: Array<'subjects' | 'timelayouts' | 'classplans'>): Promise<void> {
    const affected = await this.resolution.affectedInstances(scopeType, scopeId);
    await this.versions.bump(affected.map((i) => i.id), kinds);
  }

  private async bumpForScopes(
    scopes: Array<{ scopeType: ScopeType; scopeId: string | null }>,
    kinds: Array<'subjects' | 'timelayouts' | 'classplans'>,
  ): Promise<void> {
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
