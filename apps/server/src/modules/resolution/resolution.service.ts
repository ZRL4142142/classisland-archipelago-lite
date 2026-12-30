import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  DEFAULT_CREDENTIALS,
  DEFAULT_POLICY,
  type CiClassPlan,
  type CiProfile,
  type CiSubject,
  type CiTimeLayout,
  type DataSourceKind,
  type DistributionKind,
  type ScopeType,
} from '@archipelago/shared';
import {
  ClassPlanEntity,
  DistributionSetEntity,
  InstanceEntity,
  InstanceFileOverrideEntity,
  SubjectEntity,
  TimeLayoutEntity,
} from '../../database/entities';

const DEFAULT_GROUP_GUID = 'ACAF4EF0-E261-4262-B941-34EA93CB4369';

@Injectable()
export class ResolutionService {
  constructor(
    @InjectRepository(InstanceEntity) private readonly instances: Repository<InstanceEntity>,
    @InjectRepository(SubjectEntity) private readonly subjects: Repository<SubjectEntity>,
    @InjectRepository(TimeLayoutEntity) private readonly timeLayouts: Repository<TimeLayoutEntity>,
    @InjectRepository(ClassPlanEntity) private readonly classPlans: Repository<ClassPlanEntity>,
    @InjectRepository(DistributionSetEntity) private readonly sets: Repository<DistributionSetEntity>,
    @InjectRepository(InstanceFileOverrideEntity) private readonly overrides: Repository<InstanceFileOverrideEntity>,
  ) {}

  /* ---------- 范围匹配 ---------- */

  private scopeWhere(alias: string, instance: InstanceEntity): { sql: string; params: Record<string, unknown> } {
    const clauses = [`${alias}.scopeType = 'global'`];
    const params: Record<string, unknown> = {};
    if (instance.groupId !== null && instance.groupId !== undefined) {
      clauses.push(`(${alias}.scopeType = 'group' AND ${alias}.scopeId = :groupId)`);
      params.groupId = String(instance.groupId);
    }
    clauses.push(`(${alias}.scopeType = 'instance' AND ${alias}.scopeId = :cuid)`);
    params.cuid = instance.cuid;
    return { sql: clauses.map((c) => `(${c})`).join(' OR '), params };
  }

  /** 某个范围变更会影响哪些实例 */
  async affectedInstances(scopeType: ScopeType, scopeId: string | null): Promise<InstanceEntity[]> {
    if (scopeType === 'global') return this.instances.find();
    if (scopeType === 'instance') return this.instances.find({ where: { cuid: scopeId ?? '' } });
    const groupId = Number(scopeId);
    if (!Number.isFinite(groupId)) return [];
    return this.instances.find({ where: { groupId } });
  }

  async allInstances(): Promise<InstanceEntity[]> {
    return this.instances.find();
  }

  /* ---------- 档案对象 ---------- */

  async effectiveSubjects(instance: InstanceEntity): Promise<SubjectEntity[]> {
    const { sql, params } = this.scopeWhere('s', instance);
    return this.subjects.createQueryBuilder('s').where(sql, params).orderBy('s.name', 'ASC').getMany();
  }

  async effectiveTimeLayouts(instance: InstanceEntity): Promise<TimeLayoutEntity[]> {
    const { sql, params } = this.scopeWhere('t', instance);
    const rows = await this.timeLayouts
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.items', 'items')
      .where(sql, params)
      .orderBy('t.name', 'ASC')
      .addOrderBy('items.sortOrder', 'ASC')
      .getMany();
    return rows;
  }

  async effectiveClassPlans(instance: InstanceEntity): Promise<ClassPlanEntity[]> {
    const { sql, params } = this.scopeWhere('c', instance);
    return this.classPlans
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.classes', 'classes')
      .where(sql, params)
      .orderBy('c.name', 'ASC')
      .addOrderBy('classes.sortOrder', 'ASC')
      .getMany();
  }

  /* ---------- 分发集合 ---------- */

  async effectiveSet(kind: DistributionKind, instance: InstanceEntity): Promise<DistributionSetEntity | null> {
    const rows = await this.sets.find({ where: { kind, enabled: true } });
    const byPrecedence = (row: DistributionSetEntity): number => {
      if (row.scopeType === 'instance' && row.scopeId === instance.cuid) return 3;
      if (row.scopeType === 'group' && instance.groupId !== null && row.scopeId === String(instance.groupId)) return 2;
      if (row.scopeType === 'global') return 1;
      return 0;
    };
    const matched = rows.map((row) => ({ row, rank: byPrecedence(row) })).filter((x) => x.rank > 0);
    matched.sort((a, b) => b.rank - a.rank || b.row.updatedAt.getTime() - a.row.updatedAt.getTime());
    return matched[0]?.row ?? null;
  }

  /* ---------- 文件覆盖 ---------- */

  async getOverride(instanceId: number, kind: DataSourceKind): Promise<InstanceFileOverrideEntity | null> {
    return this.overrides.findOne({ where: { instanceId, kind } });
  }

  async listOverrides(instanceId: number): Promise<InstanceFileOverrideEntity[]> {
    return this.overrides.find({ where: { instanceId } });
  }

  async saveOverride(instanceId: number, kind: DataSourceKind, content: string): Promise<InstanceFileOverrideEntity> {
    const existing = await this.getOverride(instanceId, kind);
    if (existing) {
      existing.content = content;
      return this.overrides.save(existing);
    }
    return this.overrides.save(this.overrides.create({ instanceId, kind, content }));
  }

  async removeOverride(instanceId: number, kind: DataSourceKind): Promise<boolean> {
    const existing = await this.getOverride(instanceId, kind);
    if (!existing) return false;
    await this.overrides.remove(existing);
    return true;
  }

  /* ---------- 转换为 ClassIsland 档案 JSON ---------- */

  buildSubjectsProfile(subjects: SubjectEntity[]): CiProfile {
    const dict: Record<string, CiSubject> = {};
    for (const subject of subjects) {
      dict[subject.id] = {
        Name: subject.name,
        Initial: subject.initial || subject.name.slice(0, 1),
        TeacherName: subject.teacherName ?? '',
        IsOutDoor: subject.isOutDoor,
        AttachedObjects: (subject.attachedObjects ?? {}) as Record<string, never>,
        IsActive: false,
      };
    }
    return { Name: '', TimeLayouts: {}, ClassPlans: {}, Subjects: dict };
  }

  buildTimeLayoutsProfile(layouts: TimeLayoutEntity[]): CiProfile {
    const dict: Record<string, CiTimeLayout> = {};
    for (const layout of layouts) {
      const items = [...(layout.items ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
      dict[layout.id] = {
        Name: layout.name,
        Layouts: items.map((item) => ({
          StartTime: item.startTime,
          EndTime: item.endTime,
          StartSecond: `2024-01-01T${item.startTime}`,
          EndSecond: `2024-01-01T${item.endTime}`,
          TimeType: item.timeType,
          IsHideDefault: item.isHideDefault,
          DefaultClassId: item.defaultClassId || '',
          BreakName: item.breakName ?? '',
          ActionSet: null,
          AttachedObjects: {},
          IsActive: false,
        })),
        IsActivated: false,
        IsActivatedManually: false,
        IsOverlay: false,
        OverlaySourceId: null,
        AttachedObjects: (layout.attachedObjects ?? {}) as Record<string, never>,
        IsActive: false,
      };
    }
    return { Name: '', TimeLayouts: dict, ClassPlans: {}, Subjects: {} };
  }

  buildClassPlansProfile(plans: ClassPlanEntity[]): CiProfile {
    const dict: Record<string, CiClassPlan> = {};
    for (const plan of plans) {
      const classes = [...(plan.classes ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
      dict[plan.id] = {
        Name: plan.name,
        TimeLayoutId: plan.timeLayoutId,
        Classes: classes.map((c) => ({
          SubjectId: c.subjectId,
          IsChangedClass: c.isChangedClass,
          IsEnabled: c.isEnabled,
          AttachedObjects: {},
          IsActive: false,
        })),
        TimeRule: {
          WeekDay: plan.weekDay,
          WeekCountDiv: plan.weekCountDiv,
          WeekCountDivTotal: plan.weekCountDivTotal,
        },
        IsOverlay: false,
        OverlaySourceId: null,
        OverlaySetupTime: new Date().toISOString(),
        IsEnabled: plan.isEnabled,
        AssociatedGroup: DEFAULT_GROUP_GUID,
        AttachedObjects: (plan.attachedObjects ?? {}) as Record<string, never>,
        IsActive: false,
      };
    }
    return { Name: '', TimeLayouts: {}, ClassPlans: dict, Subjects: {} };
  }

  /* ---------- 分发集合默认值 ---------- */

  defaultContent(kind: DistributionKind): unknown {
    switch (kind) {
      case 'policy':
        return DEFAULT_POLICY;
      case 'credentials':
        return DEFAULT_CREDENTIALS;
      default:
        return {};
    }
  }

  /* ---------- 统计 ---------- */

  async effectiveCounts(instance: InstanceEntity): Promise<Partial<Record<DataSourceKind, number>>> {
    const [subjects, layouts, plans, policy, credentials, defaultSettings, components] = await Promise.all([
      this.effectiveSubjects(instance),
      this.effectiveTimeLayouts(instance),
      this.effectiveClassPlans(instance),
      this.effectiveSet('policy', instance),
      this.effectiveSet('credentials', instance),
      this.effectiveSet('defaultSettings', instance),
      this.effectiveSet('components', instance),
    ]);
    return {
      subjects: subjects.length,
      timelayouts: layouts.length,
      classplans: plans.length,
      policy: policy ? 1 : 0,
      credentials: credentials ? 1 : 0,
      defaultSettings: defaultSettings ? 1 : 0,
      components: components ? 1 : 0,
    };
  }

  /** 结构化对象的简要描述（实例详情页展示生效对象） */
  async describeEffective(instance: InstanceEntity) {
    const [subjects, layouts, plans, policy, credentials, defaultSettings, components] = await Promise.all([
      this.effectiveSubjects(instance),
      this.effectiveTimeLayouts(instance),
      this.effectiveClassPlans(instance),
      this.effectiveSet('policy', instance),
      this.effectiveSet('credentials', instance),
      this.effectiveSet('defaultSettings', instance),
      this.effectiveSet('components', instance),
    ]);
    const map = (rows: Array<{ id: string; name: string; scopeType: ScopeType; scopeId: string | null }>) =>
      rows.map((r) => ({ id: r.id, name: r.name, scopeType: r.scopeType, scopeId: r.scopeId }));
    const set = (row: DistributionSetEntity | null) =>
      row ? { id: row.id, name: row.name, scopeType: row.scopeType, scopeId: row.scopeId } : null;
    return {
      subjects: map(subjects),
      timelayouts: map(layouts),
      classplans: map(plans),
      policy: set(policy),
      credentials: set(credentials),
      defaultSettings: set(defaultSettings),
      components: set(components),
    };
  }

  async instancesByIds(ids: number[]): Promise<InstanceEntity[]> {
    if (ids.length === 0) return [];
    return this.instances.find({ where: { id: In(ids) } });
  }
}
