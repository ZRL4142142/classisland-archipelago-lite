import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, Plus, Puzzle, ShieldCheck, Sliders, Trash2, TrendingUp } from 'lucide-react';
import {
  DEFAULT_CREDENTIALS,
  DEFAULT_POLICY,
  type DistributionKind,
  type DistributionSetDto,
  type ManagementCredentialConfig,
  type ManagementPolicy,
  type ScopeType,
} from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatRelative } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import { ScopePicker, scopeLabel, type ScopeValue } from '../components/ScopePicker';
import { CredentialsEditor, PolicyEditor } from '../components/ConfigEditors';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  JsonEditor,
  Switch,
  Tabs,
  TextArea,
  TextField,
  useSnackbar,
  type Column,
} from '../components/ui';

const KIND_META: Record<DistributionKind, { label: string; icon: typeof ShieldCheck; description: string; hint: string }> = {
  policy: {
    label: '限制策略',
    icon: ShieldCheck,
    description: '控制客户端允许的操作：是否禁止编辑档案、设置、退出集控等。',
    hint: 'ManagementPolicy：全部为布尔开关',
  },
  credentials: {
    label: '凭据',
    icon: KeyRound,
    description: '下发给客户端的管理凭据及各操作的授权级别。',
    hint: 'ManagementCredentialConfig：UserCredential / AdminCredential 与 7 个授权级别',
  },
  defaultSettings: {
    label: '默认设置',
    icon: Sliders,
    description: '作为客户端初始设置下发的应用设置 JSON。',
    hint: 'ClassIsland 应用设置 JSON（Settings 对象）',
  },
  components: {
    label: '组件设置',
    icon: Puzzle,
    description: '下发给客户端的组件配置（组件 ID → 配置对象）。',
    hint: '组件配置 JSON：{ "<组件ID>": { ... } }',
  },
};

const KINDS: DistributionKind[] = ['policy', 'credentials', 'defaultSettings', 'components'];

interface Draft {
  id?: number;
  name: string;
  description: string;
  scope: ScopeValue;
  enabled: boolean;
  policy: ManagementPolicy;
  credentials: ManagementCredentialConfig;
  jsonText: string;
}

const EMPTY_JSON = '{}';

function defaultDraft(kind: DistributionKind): Draft {
  return {
    name: '',
    description: '',
    scope: { scopeType: 'global', scopeId: null },
    enabled: true,
    policy: { ...DEFAULT_POLICY },
    credentials: { ...DEFAULT_CREDENTIALS },
    jsonText: kind === 'defaultSettings' ? EMPTY_JSON : EMPTY_JSON,
  };
}

export function DistributionPage() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const canWrite = can(['admin', 'teacher']);

  const [kind, setKind] = useState<DistributionKind>('policy');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DistributionSetDto | null>(null);
  const [saving, setSaving] = useState(false);

  const groups = useQuery({ queryKey: ['groups'], queryFn: api.groups.list });
  const instances = useQuery({ queryKey: ['instances', 'all'], queryFn: () => api.instances.list({ page: 1, pageSize: 200 }) });
  const list = useQuery({ queryKey: ['distribution', kind], queryFn: () => api.distribution.list(kind) });

  const groupList = groups.data ?? [];
  const instanceList = instances.data?.items ?? [];
  const meta = KIND_META[kind];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['distribution', kind] });
    void queryClient.invalidateQueries({ queryKey: ['instances'] });
    void queryClient.invalidateQueries({ queryKey: ['mgmt-files'] });
  };

  const openEditor = (set?: DistributionSetDto) => {
    if (!set) {
      setDraft(defaultDraft(kind));
      return;
    }
    setDraft({
      id: set.id,
      name: set.name,
      description: set.description,
      scope: { scopeType: set.scopeType, scopeId: set.scopeId },
      enabled: set.enabled,
      policy: { ...DEFAULT_POLICY, ...((set.data ?? {}) as Partial<ManagementPolicy>) },
      credentials: { ...DEFAULT_CREDENTIALS, ...((set.data ?? {}) as Partial<ManagementCredentialConfig>) },
      jsonText: JSON.stringify(set.data ?? {}, null, 2),
    });
  };

  const save = async () => {
    if (!draft || !draft.name.trim()) {
      show('请填写集合名称', 'error');
      return;
    }
    if (draft.scope.scopeType !== 'global' && !draft.scope.scopeId) {
      show('请选择分组或实例', 'error');
      return;
    }
    let data: unknown;
    if (kind === 'policy') data = draft.policy;
    else if (kind === 'credentials') data = draft.credentials;
    else {
      try {
        data = JSON.parse(draft.jsonText || '{}');
      } catch (error) {
        show(`内容不是合法 JSON：${(error as Error).message}`, 'error');
        return;
      }
    }
    const body = {
      name: draft.name.trim(),
      description: draft.description,
      scopeType: draft.scope.scopeType,
      scopeId: draft.scope.scopeType === 'global' ? null : draft.scope.scopeId,
      enabled: draft.enabled,
      data,
    };
    setSaving(true);
    try {
      if (draft.id) await api.distribution.update(kind, draft.id, body);
      else await api.distribution.create(kind, body);
      show(draft.id ? '分发集合已更新' : '分发集合已创建', 'success');
      setDraft(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const bump = async (set: DistributionSetDto) => {
    try {
      await api.distribution.bump(kind, set.id);
      show(`版本已提升，客户端下次检查会重新拉取`, 'success');
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '操作失败', 'error');
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.distribution.remove(kind, deleteTarget.id);
      show('已删除分发集合', 'success');
      setDeleteTarget(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '删除失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (set: DistributionSetDto, enabled: boolean) => {
    try {
      await api.distribution.update(kind, set.id, { enabled });
      show(enabled ? '已启用' : '已停用', 'success');
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '操作失败', 'error');
    }
  };

  const columns = useMemo<Array<Column<DistributionSetDto>>>(
    () => [
      {
        key: 'name',
        header: '集合',
        render: (row) => (
          <span>
            <span className="block text-body-large text-on-surface">{row.name}</span>
            <span className="block text-label-small text-on-surface-variant">{row.description || '—'}</span>
          </span>
        ),
      },
      {
        key: 'scope',
        header: '分发范围',
        render: (row) => <Badge tone={row.scopeType === 'global' ? 'neutral' : 'primary'}>{scopeLabel({ scopeType: row.scopeType, scopeId: row.scopeId }, groupList, instanceList)}</Badge>,
      },
      {
        key: 'enabled',
        header: '启用',
        render: (row) => (
          <Switch checked={row.enabled} disabled={!canWrite} onChange={(value) => void toggleEnabled(row, value)} />
        ),
      },
      { key: 'version', header: '版本', render: (row) => <Badge tone="tertiary">v{row.version}</Badge> },
      { key: 'updated', header: '更新时间', render: (row) => formatRelative(row.updatedAt) },
      {
        key: 'actions',
        header: '',
        align: 'right',
        render: (row) =>
          canWrite ? (
            <span className="inline-flex items-center gap-1">
              <IconButton label="编辑" size="sm" onClick={() => openEditor(row)}>
                <Pencil className="size-4" />
              </IconButton>
              <IconButton label="提升版本" size="sm" onClick={() => void bump(row)}>
                <TrendingUp className="size-4" />
              </IconButton>
              <IconButton label="删除" size="sm" onClick={() => setDeleteTarget(row)}>
                <Trash2 className="size-4" />
              </IconButton>
            </span>
          ) : null,
      },
    ],
    [groupList, instanceList, canWrite, kind],
  );

  const Icon = meta.icon;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Icon className="size-6" />}
        title="分发配置"
        description="按范围下发限制策略、凭据、默认设置与组件配置。同一实例命中多个集合时，按 实例 › 分组 › 全局 的顺序取第一个启用的集合。"
        actions={
          canWrite ? (
            <Button icon={<Plus className="size-4" />} onClick={() => openEditor()}>
              新建{meta.label}
            </Button>
          ) : null
        }
      />

      <Tabs<DistributionKind>
        value={kind}
        onChange={setKind}
        items={KINDS.map((k) => {
          const IconItem = KIND_META[k].icon;
          return { value: k, label: KIND_META[k].label, icon: <IconItem className="size-4" /> };
        })}
      />

      <div className="rounded-xl bg-secondary-container/60 px-5 py-4 text-body-medium text-on-secondary-container">
        <span className="font-medium">{meta.label}：</span>
        {meta.description}
        <span className="ml-2 font-mono text-label-small opacity-75">{meta.hint}</span>
      </div>

      <DataTable
        columns={columns}
        rows={list.data ?? []}
        rowKey={(row) => row.id}
        loading={list.isLoading}
        empty={<EmptyState icon={<Icon className="size-8" />} title={`还没有${meta.label}集合`} description="新建一个集合并选择分发范围，即可让对应实例拉取。" />}
      />

      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        size="xl"
        title={draft?.id ? `编辑${meta.label}` : `新建${meta.label}`}
        description="data 发生变化时版本号会自动递增，在线客户端会收到数据更新通知。"
        footer={
          <>
            <Button variant="text" onClick={() => setDraft(null)}>
              取消
            </Button>
            <Button loading={saving} onClick={save}>
              保存
            </Button>
          </>
        }
      >
        {draft ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="集合名称" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <TextField label="描述（可选）" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </div>
            <div className="rounded-lg bg-surface-container-high p-4">
              <Switch checked={draft.enabled} onChange={(v) => setDraft({ ...draft, enabled: v })} label="启用该集合" description="停用后不会参与实例生效对象的解析" />
            </div>
            <ScopePicker value={draft.scope} onChange={(scope) => setDraft({ ...draft, scope })} groups={groupList} instances={instanceList} />

            {kind === 'policy' ? <PolicyEditor value={draft.policy} onChange={(policy) => setDraft({ ...draft, policy })} /> : null}
            {kind === 'credentials' ? <CredentialsEditor value={draft.credentials} onChange={(credentials) => setDraft({ ...draft, credentials })} /> : null}
            {kind === 'defaultSettings' || kind === 'components' ? (
              <div>
                <JsonEditor label={`${meta.label} JSON`} rows={16} value={draft.jsonText} onChange={(jsonText) => setDraft({ ...draft, jsonText })} />
                <p className="mt-1.5 text-label-small text-on-surface-variant">{meta.hint}</p>
              </div>
            ) : null}
            {kind === 'defaultSettings' ? (
              <TextArea label="备注" rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} hint="这里可以补充说明该默认设置适用的班级或场景" />
            ) : null}
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title="删除分发集合？"
        description={deleteTarget ? `将删除「${deleteTarget.name}」，使用该集合的实例会回退到上一级范围或默认内容。` : undefined}
        footer={
          <>
            <Button variant="text" onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button variant="danger" loading={saving} onClick={remove}>
              确认删除
            </Button>
          </>
        }
      />
    </div>
  );
}
