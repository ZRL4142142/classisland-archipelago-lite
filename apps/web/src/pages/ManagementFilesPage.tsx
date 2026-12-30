import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CalendarDays,
  Check,
  Clock,
  Download,
  FileJson,
  KeyRound,
  Pencil,
  Puzzle,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  DATA_SOURCE_KINDS,
  DATA_SOURCE_LABELS,
  DEFAULT_CREDENTIALS,
  DEFAULT_POLICY,
  type DataSourceKind,
  type ManagementCredentialConfig,
  type ManagementPolicy,
  type ScopeType,
} from '@archipelago/shared';
import { api, getToken, type ManagementFileDescriptor, type ManifestTemplate } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadJson, formatBytes, prettyJson } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import { CredentialsEditor, PolicyEditor } from '../components/ConfigEditors';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  Dialog,
  EmptyState,
  IconButton,
  JsonEditor,
  LoadingBlock,
  SectionTitle,
  SegmentedButton,
  Switch,
  TextField,
  useSnackbar,
} from '../components/ui';
import { cn } from '../lib/cn';

const SOURCE_ICON: Record<DataSourceKind, typeof FileJson> = {
  classplans: CalendarDays,
  timelayouts: Clock,
  subjects: BookOpen,
  policy: ShieldCheck,
  credentials: KeyRound,
  defaultSettings: Sliders,
  components: Puzzle,
};

const SOURCE_BADGE: Record<ManagementFileDescriptor['source'], { label: string; tone: 'tertiary' | 'primary' | 'neutral' }> = {
  override: { label: '实例覆盖', tone: 'tertiary' },
  resolved: { label: '平台生成', tone: 'primary' },
  default: { label: '默认内容', tone: 'neutral' },
};

const SOURCE_HINT: Record<DataSourceKind, string> = {
  classplans: 'CiProfile：{ Name, ClassPlans: { "<GUID>": CiClassPlan } }',
  timelayouts: 'CiProfile：{ Name, TimeLayouts: { "<GUID>": CiTimeLayout } }',
  subjects: 'CiProfile：{ Name, Subjects: { "<GUID>": CiSubject } }',
  policy: 'ManagementPolicy：全部布尔开关',
  credentials: 'ManagementCredentialConfig：凭据与授权级别',
  defaultSettings: 'ClassIsland 应用设置 JSON（Settings 对象）',
  components: '组件配置 JSON（组件 ID → 配置对象）',
};

const FORM_KINDS: DataSourceKind[] = ['policy', 'credentials'];

interface EditorState {
  kind: DataSourceKind;
  mode: 'form' | 'json';
  text: string;
  policy: ManagementPolicy;
  credentials: ManagementCredentialConfig;
}

async function downloadInstanceFile(instanceId: number, kind: string, filename: string): Promise<void> {
  const token = getToken();
  const response = await fetch(api.managementFiles.downloadUrl(instanceId, kind), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error(`下载失败（${response.status}）`);
  downloadJson(filename, await response.text());
}

export function ManagementFilesPage() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const canWrite = can(['admin', 'teacher']);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [templateDraft, setTemplateDraft] = useState<ManifestTemplate | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [viewer, setViewer] = useState<{ title: string; content: string } | null>(null);
  const [resetKind, setResetKind] = useState<DataSourceKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [pushing, setPushing] = useState(false);

  const instances = useQuery({
    queryKey: ['instances', 'mgmt-files'],
    queryFn: () => api.instances.list({ page: 1, pageSize: 200 }),
  });
  const template = useQuery({ queryKey: ['mgmt-template'], queryFn: api.managementFiles.template });

  useEffect(() => {
    if (template.data) setTemplateDraft(template.data);
  }, [template.data]);

  const filtered = useMemo(() => {
    const list = instances.data?.items ?? [];
    const keyword = search.trim().toLowerCase();
    if (!keyword) return list;
    return list.filter((item) =>
      [item.name, item.clientId, item.cuid, item.groupName ?? ''].some((field) => field.toLowerCase().includes(keyword)),
    );
  }, [instances.data, search]);

  useEffect(() => {
    if (selectedId === null && filtered.length > 0) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  const describe = useQuery({
    queryKey: ['mgmt-files', selectedId],
    queryFn: () => api.managementFiles.describe(selectedId as number),
    enabled: selectedId !== null,
  });

  const templateDirty = useMemo(
    () => Boolean(templateDraft && template.data && JSON.stringify(templateDraft) !== JSON.stringify(template.data)),
    [templateDraft, template.data],
  );

  const saveTemplate = async () => {
    if (!templateDraft) return;
    setSaving(true);
    try {
      await api.managementFiles.updateTemplate(templateDraft);
      show('清单模板已保存，所有实例的清单会立即生效', 'success');
      void queryClient.invalidateQueries({ queryKey: ['mgmt-template'] });
      void queryClient.invalidateQueries({ queryKey: ['mgmt-files'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEditor = (file: ManagementFileDescriptor) => {
    const kind = file.kind as DataSourceKind;
    setEditor({
      kind,
      mode: FORM_KINDS.includes(kind) ? 'form' : 'json',
      text: file.raw,
      policy: { ...DEFAULT_POLICY, ...((file.content ?? {}) as Partial<ManagementPolicy>) },
      credentials: { ...DEFAULT_CREDENTIALS, ...((file.content ?? {}) as Partial<ManagementCredentialConfig>) },
    });
  };

  const saveOverride = async () => {
    if (!editor || selectedId === null) return;
    let payload: unknown;
    if (editor.mode === 'form') {
      payload = editor.kind === 'policy' ? editor.policy : editor.credentials;
    } else {
      try {
        payload = JSON.parse(editor.text);
      } catch (error) {
        show(`内容不是合法 JSON：${(error as Error).message}`, 'error');
        return;
      }
    }
    setSaving(true);
    try {
      await api.managementFiles.save(selectedId, editor.kind, payload);
      show(`${DATA_SOURCE_LABELS[editor.kind]} 文件已保存为实例覆盖，版本已递增`, 'success');
      setEditor(null);
      void queryClient.invalidateQueries({ queryKey: ['mgmt-files', selectedId] });
      void queryClient.invalidateQueries({ queryKey: ['instances'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetOverride = async () => {
    if (resetKind === null || selectedId === null) return;
    setSaving(true);
    try {
      await api.managementFiles.reset(selectedId, resetKind);
      show('已还原为平台生成的内容', 'success');
      setResetKind(null);
      void queryClient.invalidateQueries({ queryKey: ['mgmt-files', selectedId] });
      void queryClient.invalidateQueries({ queryKey: ['instances'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '还原失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const pushUpdate = async () => {
    if (selectedId === null) return;
    setPushing(true);
    try {
      await api.managementFiles.push(selectedId);
      show('已通知在线客户端重新拉取清单与文件', 'success');
    } catch (error) {
      show(error instanceof Error ? error.message : '推送失败', 'error');
    } finally {
      setPushing(false);
    }
  };

  const current = describe.data;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<FileJson className="size-6" />}
        title="集控文件"
        description="集控清单与 7 个数据文件的配置中心：直接编辑策略、凭据、默认设置等文件，或把任意文件覆盖为该实例的专属版本。"
        actions={
          canWrite && selectedId !== null ? (
            <Button icon={<Send className="size-4" />} loading={pushing} onClick={pushUpdate} variant="tonal">
              推送更新
            </Button>
          ) : null
        }
      />

      {/* 清单模板 */}
      <Card variant="filled" padding="lg">
        <SectionTitle
          title="清单模板（全局）"
          description="决定下发给客户端的 manifest 结构：哪些数据源启用、各自的路径是什么。路径会拼成 {host}/api/v1/client/{cuid}/<路径>。"
          action={
            canWrite ? (
              <Button icon={<Save className="size-4" />} loading={saving} disabled={!templateDirty} onClick={saveTemplate}>
                保存模板
              </Button>
            ) : null
          }
        />
        {!templateDraft ? (
          <LoadingBlock label="正在载入模板…" />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <div className="mb-1.5 text-label-large text-on-surface-variant">服务器类型（ServerKind）</div>
                <SegmentedButton
                  value={String(templateDraft.serverKind)}
                  onChange={(value) => setTemplateDraft({ ...templateDraft, serverKind: Number(value) })}
                  options={[
                    { value: '1', label: '集控服务器（1）' },
                    { value: '0', label: '无服务器（0）' },
                  ]}
                />
              </div>
              <div className="rounded-lg bg-secondary-container px-4 py-3 text-body-small text-on-secondary-container">
                客户端会依据清单里的 <span className="font-mono">CoreVersion</span> 与本地核心版本比对，主版本一致才会采用集控数据。
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {DATA_SOURCE_KINDS.map((kind) => {
                const Icon = SOURCE_ICON[kind];
                const source = templateDraft.sources[kind];
                return (
                  <div key={kind} className="rounded-lg border border-outline-variant bg-surface p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="flex size-9 items-center justify-center rounded-[12px] bg-primary-container text-on-primary-container">
                          <Icon className="size-4.5" />
                        </span>
                        <div>
                          <div className="text-title-small text-on-surface">{DATA_SOURCE_LABELS[kind]}</div>
                          <div className="text-label-small text-on-surface-variant">{kind}</div>
                        </div>
                      </div>
                      <Switch
                        checked={source.enabled}
                        disabled={!canWrite}
                        onChange={(enabled) =>
                          setTemplateDraft({
                            ...templateDraft,
                            sources: { ...templateDraft.sources, [kind]: { ...source, enabled } },
                          })
                        }
                      />
                    </div>
                    <div className="mt-3">
                      <TextField
                        label="文件路径"
                        value={source.path}
                        disabled={!canWrite}
                        onChange={(event) =>
                          setTemplateDraft({
                            ...templateDraft,
                            sources: { ...templateDraft.sources, [kind]: { ...source, path: event.target.value } },
                          })
                        }
                      />
                    </div>
                    <p className="mt-1.5 text-label-small text-on-surface-variant">
                      {source.enabled ? `{host}/api/v1/client/{cuid}/${source.path}` : '清单中该源为 null，客户端不会拉取'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* 实例文件 */}
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Card variant="filled" padding="none" className="h-fit lg:sticky lg:top-20">
          <div className="border-b border-outline-variant p-4">
            <TextField
              label="搜索实例"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              leadingIcon={<Search className="size-5" />}
            />
          </div>
          <div className="max-h-[560px] overflow-y-auto p-2">
            {instances.isLoading ? (
              <LoadingBlock />
            ) : filtered.length === 0 ? (
              <p className="px-4 py-8 text-center text-body-small text-on-surface-variant">没有匹配的实例</p>
            ) : (
              filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer',
                    item.id === selectedId ? 'bg-secondary-container text-on-secondary-container' : 'hover:bg-surface-container-high',
                  )}
                >
                  <span className={cn('size-2.5 shrink-0 rounded-full', item.online ? 'bg-tertiary' : 'bg-outline')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-medium">{item.name}</span>
                    <span className="block truncate text-label-small opacity-75">
                      {item.clientId || '未设置 ID'} · {item.groupName ?? '未分组'}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-6">
          {selectedId === null ? (
            <EmptyState icon={<FileJson className="size-8" />} title="选择一个实例" description="在左侧选择实例后，可以查看并修改该实例实际会拉取的集控清单与全部数据文件。" />
          ) : describe.isLoading || !current ? (
            <LoadingBlock label="正在生成该实例的集控文件…" />
          ) : (
            <>
              <Card variant="elevated" padding="lg">
                <SectionTitle
                  title={`${current.instance.name} 的集控清单`}
                  description={current.manifest.url}
                  action={
                    <div className="flex gap-2">
                      <Button variant="outlined" size="sm" icon={<FileJson className="size-4" />} onClick={() => setViewer({ title: '集控清单 manifest', content: current.manifest.raw })}>
                        查看
                      </Button>
                      <Button
                        variant="outlined"
                        size="sm"
                        icon={<Download className="size-4" />}
                        onClick={() => downloadJson(`${current.instance.cuid}-manifest.json`, current.manifest.raw)}
                      >
                        下载
                      </Button>
                    </div>
                  }
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-surface-container-high px-4 py-3">
                    <div className="text-label-medium text-on-surface-variant">机构名称</div>
                    <div className="mt-0.5 text-body-medium text-on-surface">{(current.manifest.content as { OrganizationName?: string }).OrganizationName ?? '—'}</div>
                  </div>
                  <div className="rounded-lg bg-surface-container-high px-4 py-3">
                    <div className="text-label-medium text-on-surface-variant">核心版本</div>
                    <div className="mt-0.5 text-body-medium text-on-surface">{(current.manifest.content as { CoreVersion?: string }).CoreVersion ?? '—'}</div>
                  </div>
                  <div className="rounded-lg bg-surface-container-high px-4 py-3">
                    <div className="text-label-medium text-on-surface-variant">服务器类型</div>
                    <div className="mt-0.5 text-body-medium text-on-surface">
                      {(current.manifest.content as { ServerKind?: number }).ServerKind === 1 ? '集控服务器' : '无服务器'}
                    </div>
                  </div>
                </div>
                <CodeBlock className="mt-4" content={current.manifest.raw} maxHeight="18rem" />
              </Card>

              <div className="grid gap-4 xl:grid-cols-2">
                {current.files.map((file) => {
                  const kind = file.kind as DataSourceKind;
                  const Icon = SOURCE_ICON[kind] ?? FileJson;
                  const badge = SOURCE_BADGE[file.source];
                  return (
                    <Card key={file.kind} variant="outlined" padding="md" className="flex flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-tertiary-container text-on-tertiary-container">
                            <Icon className="size-5" />
                          </span>
                          <div>
                            <div className="text-title-medium text-on-surface">{file.label}</div>
                            <div className="font-mono text-label-small text-on-surface-variant">{file.kind}</div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                          <Badge tone="neutral">v{file.version}</Badge>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5 text-label-small text-on-surface-variant">
                        <span className="rounded bg-surface-container-high px-2 py-0.5 font-mono">{file.url}</span>
                        <span className="rounded bg-surface-container-high px-2 py-0.5">{formatBytes(file.bytes)}</span>
                      </div>

                      <p className="mt-2 text-label-small text-on-surface-variant">{SOURCE_HINT[kind]}</p>

                      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
                        <Button size="sm" variant="tonal" icon={<Pencil className="size-4" />} disabled={!canWrite} onClick={() => openEditor(file)}>
                          编辑
                        </Button>
                        <Button size="sm" variant="text" icon={<FileJson className="size-4" />} onClick={() => setViewer({ title: `${file.label}（${file.kind}）`, content: file.raw })}>
                          查看
                        </Button>
                        <IconButton
                          label="下载文件"
                          size="sm"
                          onClick={() => {
                            void downloadInstanceFile(current.instance.id, file.kind, `${current.instance.cuid}-${file.kind}.json`).catch((error: unknown) =>
                              show(error instanceof Error ? error.message : '下载失败', 'error'),
                            );
                          }}
                        >
                          <Download className="size-4" />
                        </IconButton>
                        {file.source === 'override' && canWrite ? (
                          <IconButton label="还原为平台生成" size="sm" onClick={() => setResetKind(kind)}>
                            <RotateCcw className="size-4" />
                          </IconButton>
                        ) : null}
                      </div>
                      {file.source === 'override' ? (
                        <p className="mt-2 flex items-center gap-1 text-label-small text-tertiary">
                          <Check className="size-3.5" /> 该实例使用专属覆盖文件，平台数据不会影响它
                        </p>
                      ) : null}
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 编辑文件 */}
      <Dialog
        open={editor !== null}
        onClose={() => setEditor(null)}
        size="xl"
        title={editor ? `编辑 ${DATA_SOURCE_LABELS[editor.kind]}${editor.kind === 'policy' ? '（策略）' : editor.kind === 'credentials' ? '（凭据）' : ''}` : ''}
        description="保存后会写入该实例的专属覆盖文件，并自动递增版本号、向在线客户端推送更新。"
        footer={
          <>
            <Button variant="text" onClick={() => setEditor(null)}>
              取消
            </Button>
            <Button icon={<Save className="size-4" />} loading={saving} onClick={saveOverride}>
              保存为实例覆盖
            </Button>
          </>
        }
      >
        {editor ? (
          <div className="space-y-4">
            {FORM_KINDS.includes(editor.kind) ? (
              <SegmentedButton
                value={editor.mode}
                onChange={(mode) => {
                  if (mode === 'json') {
                    const value = editor.kind === 'policy' ? editor.policy : editor.credentials;
                    setEditor({ ...editor, mode, text: JSON.stringify(value, null, 2) });
                  } else {
                    try {
                      const parsed = JSON.parse(editor.text) as Record<string, unknown>;
                      setEditor(
                        editor.kind === 'policy'
                          ? { ...editor, mode, policy: { ...DEFAULT_POLICY, ...parsed } as ManagementPolicy }
                          : { ...editor, mode, credentials: { ...DEFAULT_CREDENTIALS, ...parsed } as ManagementCredentialConfig },
                      );
                    } catch {
                      show('JSON 解析失败，无法切回表单', 'error');
                    }
                  }
                }}
                options={[
                  { value: 'form' as const, label: '表单编辑' },
                  { value: 'json' as const, label: 'JSON 源码' },
                ]}
              />
            ) : null}

            {editor.mode === 'form' && editor.kind === 'policy' ? (
              <PolicyEditor value={editor.policy} onChange={(policy) => setEditor({ ...editor, policy })} />
            ) : null}
            {editor.mode === 'form' && editor.kind === 'credentials' ? (
              <CredentialsEditor value={editor.credentials} onChange={(credentials) => setEditor({ ...editor, credentials })} />
            ) : null}
            {editor.mode === 'json' ? (
              <JsonEditor
                value={editor.text}
                rows={20}
                label={`${DATA_SOURCE_LABELS[editor.kind]} JSON`}
                onChange={(text) => setEditor({ ...editor, text })}
              />
            ) : null}
            <p className="rounded-lg bg-surface-container-high px-4 py-3 text-label-small text-on-surface-variant">
              结构参考：{SOURCE_HINT[editor.kind]}
            </p>
          </div>
        ) : null}
      </Dialog>

      {/* 查看文件 */}
      <Dialog
        open={viewer !== null}
        onClose={() => setViewer(null)}
        size="xl"
        title={viewer?.title ?? ''}
        description="客户端实际收到的内容"
        footer={
          <Button variant="tonal" icon={<Download className="size-4" />} onClick={() => viewer && downloadJson(`${viewer.title}.json`, viewer.content)}>
            下载 JSON
          </Button>
        }
      >
        {viewer ? <CodeBlock content={viewer.content} maxHeight="60vh" /> : null}
      </Dialog>

      {/* 还原确认 */}
      <Dialog
        open={resetKind !== null}
        onClose={() => setResetKind(null)}
        size="sm"
        title="还原为平台生成？"
        description="会删除该实例的专属覆盖文件，改为使用档案与分发数据自动生成的内容，同时递增版本号。"
        footer={
          <>
            <Button variant="text" onClick={() => setResetKind(null)}>
              取消
            </Button>
            <Button variant="danger" loading={saving} onClick={resetOverride}>
              确认还原
            </Button>
          </>
        }
      />
    </div>
  );
}
