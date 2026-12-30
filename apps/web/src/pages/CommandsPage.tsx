import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, CircleSlash, Clock, Send, XCircle } from 'lucide-react';
import { CONSOLE_COMMAND_LABELS, type CommandDto } from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, prettyJson } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import { CommandDialog } from '../components/CommandDialog';
import {
  Badge,
  Button,
  CodeBlock,
  DataTable,
  Dialog,
  EmptyState,
  KeyValue,
  Pagination,
  useSnackbar,
  type Column,
} from '../components/ui';

export function CommandsPage() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const canWrite = can(['admin', 'teacher']);
  const [page, setPage] = useState(1);
  const [sendOpen, setSendOpen] = useState(false);
  const [detail, setDetail] = useState<CommandDto | null>(null);

  const list = useQuery({ queryKey: ['commands', page], queryFn: () => api.commands.list(page, 15) });

  const columns = useMemo<Array<Column<CommandDto>>>(
    () => [
      {
        key: 'type',
        header: '命令',
        render: (row) => (
          <span>
            <span className="block text-body-large text-on-surface">{CONSOLE_COMMAND_LABELS[row.type] ?? row.type}</span>
            <span className="block text-label-small text-on-surface-variant">{row.note || '无备注'}</span>
          </span>
        ),
      },
      { key: 'target', header: '目标', render: (row) => <span className="text-body-medium">{row.targetSummary}</span> },
      {
        key: 'result',
        header: '投递结果',
        render: (row) => (
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge tone="success">
              <CheckCircle2 className="size-3.5" /> 送达 {row.delivered}
            </Badge>
            {row.offline > 0 ? (
              <Badge>
                <CircleSlash className="size-3.5" /> 离线 {row.offline}
              </Badge>
            ) : null}
            {row.failed > 0 ? (
              <Badge tone="error">
                <XCircle className="size-3.5" /> 失败 {row.failed}
              </Badge>
            ) : null}
          </span>
        ),
      },
      { key: 'by', header: '操作人', render: (row) => row.createdBy },
      {
        key: 'at',
        header: '下发时间',
        render: (row) => (
          <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
            <Clock className="size-3.5" />
            {formatDateTime(row.createdAt)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Send className="size-6" />}
        title="命令记录"
        description="通过 gRPC 命令流向在线客户端下发的全部指令及投递结果。离线客户端不会被送达，可稍后重发。"
        actions={
          canWrite ? (
            <Button icon={<Send className="size-4" />} onClick={() => setSendOpen(true)}>
              下发命令
            </Button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        rows={list.data?.items ?? []}
        rowKey={(row) => row.id}
        loading={list.isLoading}
        onRowClick={(row) => setDetail(row)}
        empty={<EmptyState icon={<Send className="size-8" />} title="还没有下发过命令" description="可以向单个实例、分组或全部在线实例下发通知、重启或获取配置。" />}
      />

      {list.data ? <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} /> : null}

      <CommandDialog open={sendOpen} onClose={() => setSendOpen(false)} target={{ type: 'all', label: '全部在线实例' }} onSent={(command) => { setDetail(command); }} />

      <Dialog
        open={detail !== null}
        onClose={() => setDetail(null)}
        size="lg"
        title="命令详情"
        description={detail ? `${CONSOLE_COMMAND_LABELS[detail.type] ?? detail.type} · ${detail.targetSummary}` : undefined}
      >
        {detail ? (
          <div className="space-y-5">
            <KeyValue
              items={[
                { label: '操作人', value: detail.createdBy },
                { label: '下发时间', value: formatDateTime(detail.createdAt) },
                { label: '送达 / 离线 / 失败', value: `${detail.delivered} / ${detail.offline} / ${detail.failed}` },
                { label: '备注', value: detail.note || '—' },
              ]}
            />

            {detail.results.length > 0 ? (
              <div>
                <h3 className="mb-2 text-title-medium text-on-surface">各实例投递结果</h3>
                <div className="space-y-1.5">
                  {detail.results.map((result) => (
                    <div key={result.cuid} className="flex items-center justify-between gap-3 rounded-lg bg-surface-container-high px-4 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-body-medium text-on-surface">{result.instanceName}</span>
                        <span className="block truncate font-mono text-label-small text-on-surface-variant">{result.cuid}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        {result.error ? <span className="max-w-[220px] truncate text-label-small text-error">{result.error}</span> : null}
                        <Badge tone={result.status === 'delivered' ? 'success' : result.status === 'failed' ? 'error' : 'neutral'}>
                          {result.status === 'delivered' ? '已送达' : result.status === 'failed' ? '失败' : '离线'}
                        </Badge>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {detail.payload && Object.keys(detail.payload as object).length > 0 ? (
              <div>
                <h3 className="mb-2 text-title-medium text-on-surface">命令载荷</h3>
                <CodeBlock content={prettyJson(detail.payload)} maxHeight="16rem" />
              </div>
            ) : null}

            {canWrite ? (
              <Button variant="tonal" icon={<Send className="size-4" />} onClick={() => { setDetail(null); setSendOpen(true); }}>
                使用相同类型再次下发
              </Button>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
