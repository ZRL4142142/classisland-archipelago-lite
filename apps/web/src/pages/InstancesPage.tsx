import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Plus, Search, Send } from 'lucide-react';
import { DATA_SOURCE_KINDS, type DataSourceKind } from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatRelative } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import { InstanceDetailSheet } from '../components/InstanceDetailSheet';
import { CommandDialog, type CommandTarget } from '../components/CommandDialog';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  Pagination,
  SegmentedButton,
  Select,
  StatusDot,
  TextField,
  useSnackbar,
} from '../components/ui';

/** 表格中的版本徽标用短标签，7 个数据源都能放下 */
const VERSION_LABEL: Record<DataSourceKind, string> = {
  classplans: '课表',
  timelayouts: '时间',
  subjects: '科目',
  policy: '策略',
  credentials: '凭据',
  defaultSettings: '设置',
  components: '组件',
};

export function InstancesPage() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'online' | 'offline'>('all');
  const [groupId, setGroupId] = useState<string>('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ clientId: '', name: '', groupId: '' });
  const [commandTarget, setCommandTarget] = useState<CommandTarget | null>(null);

  const detailId = params.get('detail') ? Number(params.get('detail')) : null;
  const canWrite = can(['admin', 'teacher']);

  const groups = useQuery({ queryKey: ['groups'], queryFn: api.groups.list });
  const list = useQuery({
    queryKey: ['instances', { search, status, groupId, page }],
    queryFn: () =>
      api.instances.list({
        search: search || undefined,
        status: status === 'all' ? undefined : status,
        groupId: groupId ? Number(groupId) : undefined,
        page,
        pageSize: 15,
      }),
  });

  useEffect(() => {
    setPage(1);
  }, [search, status, groupId]);

  const openDetail = (id: number) => {
    const next = new URLSearchParams(params);
    next.set('detail', String(id));
    setParams(next, { replace: true });
  };

  const closeDetail = () => {
    const next = new URLSearchParams(params);
    next.delete('detail');
    setParams(next, { replace: true });
  };

  const createInstance = async () => {
    try {
      await api.instances.create({
        clientId: createForm.clientId,
        name: createForm.name || undefined,
        groupId: createForm.groupId ? Number(createForm.groupId) : null,
      });
      show('已创建预登记实例', 'success');
      setCreateOpen(false);
      setCreateForm({ clientId: '', name: '', groupId: '' });
      void queryClient.invalidateQueries({ queryKey: ['instances'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '创建失败', 'error');
    }
  };

  const columns = useMemo(
    () => [
      {
        key: 'name',
        header: '实例',
        render: (row: NonNullable<typeof list.data>['items'][number]) => (
          <div>
            <div className="text-body-large text-on-surface">{row.name}</div>
            <div className="text-body-small text-on-surface-variant">{row.clientId || '未设置 ID'} · {row.cuid.slice(0, 8)}</div>
          </div>
        ),
      },
      {
        key: 'group',
        header: '分组',
        render: (row: NonNullable<typeof list.data>['items'][number]) =>
          row.groupName ? (
            <span className="inline-flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: row.groupColor ?? '#888' }} />
              {row.groupName}
            </span>
          ) : (
            <span className="text-on-surface-variant">未分组</span>
          ),
      },
      {
        key: 'status',
        header: '状态',
        render: (row: NonNullable<typeof list.data>['items'][number]) => <StatusDot online={row.online} label={row.online ? '在线' : '离线'} />,
      },
      {
        key: 'seen',
        header: '最近在线',
        render: (row: NonNullable<typeof list.data>['items'][number]) => formatRelative(row.lastSeenAt),
      },
      {
        key: 'versions',
        header: '数据版本',
        render: (row: NonNullable<typeof list.data>['items'][number]) => (
          <div className="flex flex-wrap gap-1">
            {DATA_SOURCE_KINDS.map((kind) => (
              <Badge key={kind} tone={Number(row.versions[kind] ?? 0) > 0 ? 'primary' : 'neutral'}>
                {VERSION_LABEL[kind]} {row.versions[kind] ?? 0}
              </Badge>
            ))}
          </div>
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'right' as const,
        render: (row: NonNullable<typeof list.data>['items'][number]) =>
          canWrite ? (
            <IconButton
              label="下发命令"
              onClick={(event) => {
                event.stopPropagation();
                setCommandTarget({ type: 'instance', ids: [row.id], label: `实例：${row.name}` });
              }}
            >
              <Send className="size-4" />
            </IconButton>
          ) : null,
      },
    ],
    [canWrite],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Monitor className="size-6" />}
        title="实例"
        description="管理所有加入集控的 ClassIsland 终端，查看在线状态并下发命令。"
        actions={
          canWrite ? (
            <Button icon={<Plus className="size-4" />} onClick={() => setCreateOpen(true)}>
              预登记实例
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <TextField
            label="搜索名称 / ID / CUID / MAC"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            leadingIcon={<Search className="size-5" />}
          />
        </div>
        <div className="w-48">
          <Select
            label="分组"
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
            options={[{ value: '', label: '全部分组' }, ...(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name }))]}
          />
        </div>
        <SegmentedButton
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: '全部' },
            { value: 'online', label: '在线' },
            { value: 'offline', label: '离线' },
          ]}
        />
      </div>

      <DataTable
        columns={columns}
        rows={list.data?.items ?? []}
        rowKey={(row) => row.id}
        loading={list.isLoading}
        onRowClick={(row) => openDetail(row.id)}
        empty={<EmptyState icon={<Monitor className="size-8" />} title="没有匹配的实例" description="客户端加入集控后会出现在这里，也可以先预登记实例。" />}
      />

      {list.data ? <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} /> : null}

      <InstanceDetailSheet
        instanceId={detailId}
        groups={groups.data ?? []}
        onClose={closeDetail}
        canWrite={canWrite}
        onCommand={(id, label) => setCommandTarget({ type: 'instance', ids: [id], label: `实例：${label}` })}
      />

      <CommandDialog open={commandTarget !== null} onClose={() => setCommandTarget(null)} target={commandTarget ?? { type: 'all' }} />

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="预登记实例"
        description="填写客户端 ID（ClassIdentity）。当集控服务器禁止未登记客户端加入时，只有预登记过的 ID 才能加入。"
        footer={
          <>
            <Button variant="text" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button onClick={createInstance} disabled={!createForm.clientId.trim()}>
              创建
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <TextField label="客户端 ID（ClassIdentity）" value={createForm.clientId} onChange={(e) => setCreateForm({ ...createForm, clientId: e.target.value })} />
          <TextField label="显示名称（可选）" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} />
          <Select
            label="分组（可选）"
            value={createForm.groupId}
            onChange={(e) => setCreateForm({ ...createForm, groupId: e.target.value })}
            options={[{ value: '', label: '未分组' }, ...(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name }))]}
          />
        </div>
      </Dialog>
    </div>
  );
}
