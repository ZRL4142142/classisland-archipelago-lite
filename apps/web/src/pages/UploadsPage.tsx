import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2, Upload } from 'lucide-react';
import { CONFIG_TYPE_LABELS, CONFIG_TYPE_LOGS, type ConfigUploadDto } from '@archipelago/shared';
import { LogSnapshotView } from '../components/LogSnapshotView';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadJson, formatDateTime, prettyJson } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import {
  Badge,
  Button,
  CodeBlock,
  DataTable,
  Dialog,
  EmptyState,
  KeyValue,
  LoadingBlock,
  Pagination,
  Select,
  SideSheet,
  useSnackbar,
  type Column,
} from '../components/ui';

export function UploadsPage() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const canWrite = can(['admin', 'teacher']);

  const [page, setPage] = useState(1);
  const [instanceId, setInstanceId] = useState('');
  const [configType, setConfigType] = useState('');
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConfigUploadDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const instances = useQuery({ queryKey: ['instances', 'all'], queryFn: () => api.instances.list({ page: 1, pageSize: 200 }) });
  const list = useQuery({
    queryKey: ['uploads', { instanceId, configType, page }],
    queryFn: () =>
      api.uploads.list({
        instanceId: instanceId ? Number(instanceId) : undefined,
        configType: configType ? Number(configType) : undefined,
        page,
        pageSize: 20,
      }),
  });
  const detail = useQuery({
    queryKey: ['upload', detailId],
    queryFn: () => api.uploads.detail(detailId as number),
    enabled: detailId !== null,
  });

  const columns = useMemo<Array<Column<ConfigUploadDto>>>(
    () => [
      { key: 'time', header: '上传时间', render: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span> },
      {
        key: 'instance',
        header: '实例',
        render: (row) => (
          <span>
            <span className="block text-body-medium text-on-surface">{row.instanceName}</span>
            <span className="block font-mono text-label-small text-on-surface-variant">{row.cuid.slice(0, 8)}</span>
          </span>
        ),
      },
      { key: 'type', header: '配置类型', render: (row) => <Badge tone="primary">{row.configTypeName}</Badge> },
      {
        key: 'guid',
        header: '请求 GUID',
        render: (row) => <span className="font-mono text-label-small text-on-surface-variant">{row.requestGuid ? row.requestGuid.slice(0, 18) : '—'}</span>,
      },
      {
        key: 'size',
        header: '大小',
        render: (row) => <span className="text-label-small text-on-surface-variant">{new Blob([row.payload ?? '']).size} B</span>,
      },
    ],
    [],
  );

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.uploads.remove(deleteTarget.id);
      show('上传记录已删除', 'success');
      if (detailId === deleteTarget.id) setDetailId(null);
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['uploads'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const current = detail.data;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Upload className="size-6" />}
        title="客户端上传"
        description="通过「获取配置」命令收集回来的客户端配置、日志与档案，会在这里按类型归档。"
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-64">
          <Select
            label="实例"
            value={instanceId}
            onChange={(e) => {
              setInstanceId(e.target.value);
              setPage(1);
            }}
            options={[{ value: '', label: '全部实例' }, ...(instances.data?.items ?? []).map((i) => ({ value: String(i.id), label: i.name }))]}
          />
        </div>
        <div className="w-56">
          <Select
            label="配置类型"
            value={configType}
            onChange={(e) => {
              setConfigType(e.target.value);
              setPage(1);
            }}
            options={[{ value: '', label: '全部类型' }, ...Object.entries(CONFIG_TYPE_LABELS).filter(([value]) => Number(value) > 0).map(([value, label]) => ({ value: Number(value), label }))]}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={list.data?.items ?? []}
        rowKey={(row) => row.id}
        loading={list.isLoading}
        onRowClick={(row) => setDetailId(row.id)}
        empty={<EmptyState icon={<Upload className="size-8" />} title="暂无上传记录" description="向在线实例下发「获取客户端配置」命令，客户端会通过 ConfigUpload 回传。" />}
      />

      {list.data ? <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} /> : null}

      <SideSheet
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        width="xl"
        title={current ? current.configTypeName : '上传详情'}
        description={current ? `${current.instanceName} · ${formatDateTime(current.createdAt)}` : undefined}
        footer={
          current ? (
            <>
              {canWrite ? (
                <Button variant="text" className="text-error" icon={<Trash2 className="size-4" />} onClick={() => setDeleteTarget(current)}>
                  删除
                </Button>
              ) : null}
              <Button
                icon={<Download className="size-4" />}
                onClick={() => downloadJson(`${current.cuid}-${current.configType}.json`, current.parsed ? prettyJson(current.parsed) : current.payload)}
              >
                下载 JSON
              </Button>
            </>
          ) : null
        }
      >
        {detail.isLoading || !current ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-5">
            <KeyValue
              items={[
                { label: '配置类型', value: `${current.configTypeName}（${current.configType}）` },
                { label: '请求 GUID', value: <span className="font-mono text-label-small">{current.requestGuid || '—'}</span> },
                { label: '实例', value: `${current.instanceName}（${current.cuid.slice(0, 8)}）` },
                { label: '上传时间', value: formatDateTime(current.createdAt) },
              ]}
            />
            {current.configType === CONFIG_TYPE_LOGS ? (
              <div>
                <h3 className="mb-2 text-title-medium text-on-surface">运行日志快照</h3>
                <LogSnapshotView uploadId={current.id} />
              </div>
            ) : (
              <div>
                <h3 className="mb-2 text-title-medium text-on-surface">{current.parsed ? '解析结果' : '原始载荷'}</h3>
                <CodeBlock content={current.parsed ? prettyJson(current.parsed) : current.payload || '（空）'} maxHeight="60vh" />
              </div>
            )}
          </div>
        )}
      </SideSheet>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title="删除上传记录？"
        description="删除后无法恢复该客户端上报的配置内容。"
        footer={
          <>
            <Button variant="text" onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button variant="danger" loading={deleting} onClick={remove}>
              确认删除
            </Button>
          </>
        }
      />
    </div>
  );
}
