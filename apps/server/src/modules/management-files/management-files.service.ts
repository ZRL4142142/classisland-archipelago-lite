import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DATA_SOURCE_KINDS,
  DATA_SOURCE_LABELS,
  type DataSourceKind,
  type DistributionKind,
  type ManagementManifest,
} from '@archipelago/shared';
import { InstanceEntity } from '../../database/entities';
import { SettingsService } from '../settings/settings.service';
import { VersionsService } from '../versions/versions.service';
import { ResolutionService } from '../resolution/resolution.service';
import { PushService } from '../push/push.service';

export interface ManifestSourceConfig {
  enabled: boolean;
  path: string;
}

export interface ManifestTemplate {
  serverKind: number;
  sources: Record<DataSourceKind, ManifestSourceConfig>;
}

export interface FileDescriptor {
  kind: DataSourceKind;
  label: string;
  url: string;
  version: number;
  source: 'override' | 'resolved' | 'default';
  content: unknown;
  raw: string;
  bytes: number;
}

const TEMPLATE_KEY = 'manifest.template';

const DEFAULT_TEMPLATE: ManifestTemplate = {
  serverKind: 1,
  sources: {
    classplans: { enabled: true, path: 'classplans' },
    timelayouts: { enabled: true, path: 'timelayouts' },
    subjects: { enabled: true, path: 'subjects' },
    policy: { enabled: true, path: 'policy' },
    credentials: { enabled: true, path: 'credentials' },
    defaultSettings: { enabled: true, path: 'default-settings' },
    components: { enabled: true, path: 'components' },
  },
};

const MANIFEST_FIELD: Record<DataSourceKind, keyof ManagementManifest> = {
  classplans: 'ClassPlanSource',
  timelayouts: 'TimeLayoutSource',
  subjects: 'SubjectsSource',
  policy: 'PolicySource',
  credentials: 'CredentialSource',
  defaultSettings: 'DefaultSettingsSource',
  components: 'ComponentsSource',
};

@Injectable()
export class ManagementFilesService {
  private readonly logger = new Logger(ManagementFilesService.name);

  constructor(
    @InjectRepository(InstanceEntity) private readonly instances: Repository<InstanceEntity>,
    private readonly settings: SettingsService,
    private readonly versions: VersionsService,
    private readonly resolution: ResolutionService,
    private readonly push: PushService,
  ) {}

  /* ---------- 清单模板 ---------- */

  async getTemplate(): Promise<ManifestTemplate> {
    const raw = await this.settings.getRaw(TEMPLATE_KEY);
    if (!raw) return structuredClone(DEFAULT_TEMPLATE);
    try {
      const parsed = JSON.parse(raw) as Partial<ManifestTemplate>;
      const sources = { ...DEFAULT_TEMPLATE.sources, ...(parsed.sources ?? {}) } as ManifestTemplate['sources'];
      for (const kind of DATA_SOURCE_KINDS) {
        const source = sources[kind] ?? DEFAULT_TEMPLATE.sources[kind];
        sources[kind] = {
          enabled: source.enabled !== false,
          path: (source.path || DEFAULT_TEMPLATE.sources[kind].path).replace(/^\/+/, ''),
        };
      }
      return { serverKind: parsed.serverKind === 0 ? 0 : 1, sources };
    } catch {
      this.logger.warn('清单模板配置损坏，已回退到默认模板');
      return structuredClone(DEFAULT_TEMPLATE);
    }
  }

  async updateTemplate(patch: Partial<ManifestTemplate> & { sources?: Partial<Record<DataSourceKind, Partial<ManifestSourceConfig>>> }): Promise<ManifestTemplate> {
    const current = await this.getTemplate();
    const next: ManifestTemplate = {
      // 未传 serverKind 时保留当前值，避免只改 sources 时把「无服务器（0）」重置为 1
      serverKind: patch.serverKind !== undefined ? (patch.serverKind === 0 ? 0 : 1) : current.serverKind,
      sources: { ...current.sources },
    };
    for (const kind of DATA_SOURCE_KINDS) {
      const source = patch.sources?.[kind];
      if (!source) continue;
      const path = source.path !== undefined ? source.path.trim().replace(/^\/+/, '') : next.sources[kind].path;
      if (!path) throw new BadRequestException(`${DATA_SOURCE_LABELS[kind]} 的路径不能为空`);
      next.sources[kind] = { enabled: source.enabled ?? next.sources[kind].enabled, path };
    }
    await this.settings.setRaw(TEMPLATE_KEY, JSON.stringify(next));

    // 模板变化会改变客户端清单与文件地址：对受影响的数据源递增全部实例的版本并推送 DataUpdated
    const changedKinds = new Set<DataSourceKind>();
    if (next.serverKind !== current.serverKind) {
      for (const kind of DATA_SOURCE_KINDS) changedKinds.add(kind);
    }
    for (const kind of DATA_SOURCE_KINDS) {
      const before = current.sources[kind];
      const after = next.sources[kind];
      if (before.enabled !== after.enabled || before.path !== after.path) changedKinds.add(kind);
    }
    if (changedKinds.size > 0) {
      const instances = await this.instances.find();
      const ids = instances.map((item) => item.id);
      if (ids.length > 0) {
        await this.versions.bump(ids, [...changedKinds]);
        this.logger.log(`清单模板已更新：${[...changedKinds].join('、')} 数据源对 ${ids.length} 个实例递增版本并推送 DataUpdated`);
      }
    }
    return next;
  }

  /* ---------- 清单 ---------- */

  async buildManifest(instance: InstanceEntity): Promise<ManagementManifest> {
    const [organizationName, coreVersion, template, versions] = await Promise.all([
      this.settings.getOrganizationName(),
      this.settings.getCoreVersion(),
      this.getTemplate(),
      this.versions.getVersions(instance.id),
    ]);

    const manifest: ManagementManifest = {
      ClassPlanSource: { Value: null, Version: 0 },
      TimeLayoutSource: { Value: null, Version: 0 },
      SubjectsSource: { Value: null, Version: 0 },
      DefaultSettingsSource: { Value: null, Version: 0 },
      PolicySource: { Value: null, Version: 0 },
      ComponentsSource: { Value: null, Version: 0 },
      CredentialSource: { Value: null, Version: 0 },
      ServerKind: template.serverKind,
      OrganizationName: organizationName,
      CoreVersion: coreVersion,
    };

    const manifestRecord = manifest as unknown as Record<string, { Value: string | null; Version: number }>;
    for (const kind of DATA_SOURCE_KINDS) {
      const source = template.sources[kind];
      const field = MANIFEST_FIELD[kind];
      manifestRecord[field] = source.enabled
        ? { Value: `{host}/api/v1/client/{cuid}/${source.path}`, Version: versions[kind] }
        : { Value: null, Version: 0 };
    }
    return manifest;
  }

  /* ---------- 数据文件 ---------- */

  async buildFile(instance: InstanceEntity, kind: DataSourceKind): Promise<FileDescriptor> {
    const template = await this.getTemplate();
    const version = await this.versions.getVersion(instance.id, kind);
    const url = `{host}/api/v1/client/{cuid}/${template.sources[kind].path}`;

    const override = await this.resolution.getOverride(instance.id, kind);
    if (override) {
      let content: unknown;
      try {
        content = JSON.parse(override.content);
      } catch {
        throw new BadRequestException(`实例 ${instance.name} 的 ${DATA_SOURCE_LABELS[kind]} 覆盖文件不是合法 JSON`);
      }
      return { kind, label: DATA_SOURCE_LABELS[kind], url, version, source: 'override', content, raw: override.content, bytes: Buffer.byteLength(override.content) };
    }

    let content: unknown;
    let source: FileDescriptor['source'] = 'resolved';
    switch (kind) {
      case 'subjects': {
        const subjects = await this.resolution.effectiveSubjects(instance);
        content = this.resolution.buildSubjectsProfile(subjects);
        source = subjects.length > 0 ? 'resolved' : 'default';
        break;
      }
      case 'timelayouts': {
        const layouts = await this.resolution.effectiveTimeLayouts(instance);
        content = this.resolution.buildTimeLayoutsProfile(layouts);
        source = layouts.length > 0 ? 'resolved' : 'default';
        break;
      }
      case 'classplans': {
        const plans = await this.resolution.effectiveClassPlans(instance);
        content = this.resolution.buildClassPlansProfile(plans);
        source = plans.length > 0 ? 'resolved' : 'default';
        break;
      }
      default: {
        const set = await this.resolution.effectiveSet(kind as DistributionKind, instance);
        if (set) {
          content = set.data ?? this.resolution.defaultContent(kind as DistributionKind);
        } else {
          content = this.resolution.defaultContent(kind as DistributionKind);
          source = 'default';
        }
      }
    }

    const raw = JSON.stringify(content, null, 2);
    return { kind, label: DATA_SOURCE_LABELS[kind], url, version, source, content, raw, bytes: Buffer.byteLength(raw) };
  }

  async describeInstance(instanceId: number) {
    const instance = await this.instances.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('实例不存在');
    const manifest = await this.buildManifest(instance);
    const files = await Promise.all(DATA_SOURCE_KINDS.map((kind) => this.buildFile(instance, kind)));
    return {
      instance: {
        id: instance.id,
        cuid: instance.cuid,
        clientId: instance.clientId,
        name: instance.name || instance.clientId || instance.cuid,
        groupId: instance.groupId,
      },
      manifest: {
        url: '{host}/api/v1/client/{cuid}/manifest',
        content: manifest,
        raw: JSON.stringify(manifest, null, 2),
      },
      files,
    };
  }

  /* ---------- 覆盖文件（UI 直接改文件） ---------- */

  async saveOverride(instanceId: number, kind: DataSourceKind, content: unknown): Promise<FileDescriptor> {
    const instance = await this.instances.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('实例不存在');
    if (!DATA_SOURCE_KINDS.includes(kind)) throw new BadRequestException('未知的数据源类型');
    const raw = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
    try {
      JSON.parse(raw);
    } catch (error) {
      throw new BadRequestException(`内容不是合法 JSON：${(error as Error).message}`);
    }
    await this.resolution.saveOverride(instanceId, kind, raw);
    await this.versions.bump([instanceId], [kind]);
    this.logger.log(`实例 ${instance.cuid} 的 ${kind} 文件已被覆盖并推送更新`);
    return this.buildFile(instance, kind);
  }

  async removeOverride(instanceId: number, kind: DataSourceKind): Promise<FileDescriptor> {
    const instance = await this.instances.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('实例不存在');
    const removed = await this.resolution.removeOverride(instanceId, kind);
    if (removed) await this.versions.bump([instanceId], [kind]);
    return this.buildFile(instance, kind);
  }

  async pushUpdate(instanceId: number): Promise<{ pushed: boolean }> {
    const instance = await this.instances.findOne({ where: { id: instanceId } });
    if (!instance) throw new NotFoundException('实例不存在');
    await this.push.notifyDataUpdated([instanceId]);
    return { pushed: true };
  }

  async findInstanceByCuid(cuid: string): Promise<InstanceEntity> {
    const instance = await this.instances.findOne({ where: { cuid } });
    if (!instance) throw new NotFoundException('找不到请求的实例');
    return instance;
  }
}
