import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { AUDIT_EVENT_LABELS, type AuditLogDto } from '@archipelago/shared';
import { api } from '../lib/api';
import { formatDateTime, prettyJson } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import {
  Badge,
  CodeBlock,
  DataTable,
  Dialog,
  EmptyState,
  Pagination,
  Select,
  type Column,
} from '../components/ui';

const eventOptions = Object.entries(AUDIT_EVENT_LABELS).map(([value, label]) => ({ value: Number(value), label }));

export function AuditsPage() {
  const [page, setPage] = useState(1);
  const [instanceId, setInstanceId] = useState('');
  const [event, setEvent] = useState('');
  const [detail, setDetail] = useState<AuditLogDto | null>(null);

  const instances = useQuery({ queryKey: ['instances', 'all'], queryFn: () => api.instances.list({ page: 1, pageSize: 200 }) });
  const list = useQuery({
    queryKey: ['audits', { instanceId, event, page }],
    queryFn: () =>
      api.audits.list({
        instanceId: instanceId ? Number(instanceId) : undefined,
        event: event ? Number(event) : undefined,
        page,
        pageSize: 20,
      }),
  });

  const columns = useMemo<Array<Column<AuditLogDto>>>(
    () => [
      {
        key: 'time',
        header: '时间',
        render: (row) => <span className="whitespace-nowrap">{formatDateTime(row.receivedAt)}</span>,
      },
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
      { key: 'event', header: '事件', render: (row) => <Badge tone="tertiary">{row.eventName}</Badge> },
      {
        key: 'payload',
        header: '载荷',
        render: (row) => (
          <span className="block max-w-[420px] truncate font-mono text-label-small text-on-surface-variant">
            {row.payload ? JSON.stringify(row.payload) : '—'}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<ScrollText className="size-6" />}
        title="审计事件"
        description="客户端通过 Audit.LogEvent 上报的操作与状态事件，用于追踪终端上发生了什么。"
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
            label="事件类型"
            value={event}
            onChange={(e) => {
              setEvent(e.target.value);
              setPage(1);
            }}
            options={[{ value: '', label: '全部事件' }, ...eventOptions]}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={list.data?.items ?? []}
        rowKey={(row) => row.id}
        loading={list.isLoading}
        onRowClick={(row) => setDetail(row)}
        empty={<EmptyState icon={<ScrollText className="size-8" />} title="暂无审计事件" description="客户端开始上报后，事件会实时出现在这里。" />}
      />

      {list.data ? <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} /> : null}

      <Dialog
        open={detail !== null}
        onClose={() => setDetail(null)}
        size="lg"
        title={detail?.eventName ?? '审计事件'}
        description={detail ? `${detail.instanceName} · ${formatDateTime(detail.receivedAt)}` : undefined}
      >
        {detail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge tone="tertiary">{detail.eventName}</Badge>
              <Badge>事件编号 {detail.event}</Badge>
              <Badge>时间戳 {new Date(Number(detail.timestampUtc) < 1e12 ? Number(detail.timestampUtc) * 1000 : Number(detail.timestampUtc)).toLocaleString('zh-CN', { hour12: false })}</Badge>
            </div>
            {detail.payload ? <CodeBlock content={prettyJson(detail.payload)} maxHeight="24rem" /> : <p className="text-body-medium text-on-surface-variant">该事件没有附带载荷。</p>}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
