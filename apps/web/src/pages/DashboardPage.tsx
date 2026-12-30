import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowUpRight,
  FileJson,
  Monitor,
  ScrollText,
  Send,
  Upload,
  Wifi,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { api } from '../lib/api';
import { formatRelative, formatUptime } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  KeyValue,
  ListItem,
  LoadingBlock,
  SectionTitle,
  StatCard,
  StatusDot,
} from '../components/ui';

export function DashboardPage() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard.get });

  if (isLoading) return <LoadingBlock label="正在读取运行状态…" />;
  if (error || !data) return <Card variant="outlined">无法读取仪表盘数据</Card>;

  const onlineRatio = data.instances.total > 0 ? Math.round((data.instances.online / data.instances.total) * 100) : 0;

  return (
    <div className="space-y-8">
      <PageHeader
        icon={<Activity className="size-6" />}
        title={`${data.server.organizationName} · 集控总览`}
        description="实时掌握终端在线状态、命令下发与审计事件。"
        actions={
          <>
            <Button variant="tonal" icon={<FileJson className="size-4" />} onClick={() => navigate('/management-files')}>
              集控文件配置
            </Button>
            <Button icon={<Send className="size-4" />} onClick={() => navigate('/commands')}>
              发送通知
            </Button>
          </>
        }
      />

      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="在线实例"
          value={`${data.instances.online}`}
          hint={`共 ${data.instances.total} 台 · 在线率 ${onlineRatio}%`}
          icon={<Wifi className="size-5" />}
          tone="primary"
          shape="a"
        />
        <StatCard
          label="24 小时命令"
          value={data.commands.last24h}
          hint={`送达 ${data.commands.delivered} · 失败 ${data.commands.failed}`}
          icon={<Send className="size-5" />}
          tone="secondary"
          shape="b"
        />
        <StatCard
          label="24 小时审计事件"
          value={data.audits.last24h}
          hint="客户端上报的行为记录"
          icon={<ScrollText className="size-5" />}
          tone="tertiary"
          shape="a"
        />
        <StatCard
          label="配置上传记录"
          value={data.uploads.total}
          hint="客户端回传的设置 / 档案 / 日志"
          icon={<Upload className="size-5" />}
          tone="primary"
          shape="b"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <Card variant="elevated" padding="lg">
          <SectionTitle
            title="在线实例"
            description="当前保持命令流连接的终端"
            action={
              <Button variant="text" size="sm" trailingIcon={<ArrowUpRight className="size-4" />} onClick={() => navigate('/instances')}>
                全部实例
              </Button>
            }
          />
          {data.onlineInstances.length === 0 ? (
            <EmptyState icon={<Monitor className="size-8" />} title="暂无在线实例" description="客户端加入集控并完成握手后会出现在这里。" />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {data.onlineInstances.map((instance) => (
                <ListItem
                  key={instance.id}
                  onClick={() => navigate(`/instances?detail=${instance.id}`)}
                  leading={<StatusDot online />}
                  title={instance.name}
                  description={`${instance.clientId || '未设置 ID'} · ${instance.groupName ?? '未分组'}`}
                  trailing={<Badge tone="primary">v{instance.versions.subjects ?? 0}</Badge>}
                />
              ))}
            </div>
          )}
        </Card>

        <Card variant="filled" padding="lg">
          <SectionTitle title="服务器信息" description="客户端加入集控时需要用到的信息" />
          <KeyValue
            items={[
              { label: '组织名称', value: data.server.organizationName },
              { label: '集控核心版本', value: data.server.coreVersion },
              { label: '协议版本', value: `${data.server.protocolVersion}` },
              { label: 'HTTP 地址', value: data.server.httpUrl },
              { label: 'gRPC 地址', value: data.server.grpcUrl },
              { label: '运行时间', value: formatUptime(data.server.uptimeSeconds) },
              { label: '密钥指纹', value: <span className="font-mono text-body-small">{data.server.keyFingerprint || '—'}</span> },
            ]}
          />
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card variant="outlined" padding="lg">
          <SectionTitle title="最近命令" action={<Button variant="text" size="sm" onClick={() => navigate('/commands')}>查看全部</Button>} />
          <DataTable
            columns={[
              { key: 'type', header: '类型', render: (row) => <Badge tone="primary">{row.type}</Badge> },
              { key: 'target', header: '目标', render: (row) => row.targetSummary },
              { key: 'result', header: '结果', render: (row) => `送达 ${row.delivered} · 离线 ${row.offline}` },
              { key: 'time', header: '时间', render: (row) => formatRelative(row.createdAt) },
            ]}
            rows={data.recentCommands}
            rowKey={(row) => row.id}
            empty={<EmptyState title="还没有下发过命令" description="在「命令」页面可以向实例或分组推送通知。" />}
          />
        </Card>

        <Card variant="outlined" padding="lg">
          <SectionTitle title="最近审计事件" action={<Button variant="text" size="sm" onClick={() => navigate('/audits')}>查看全部</Button>} />
          {data.recentAudits.length === 0 ? (
            <EmptyState title="暂无审计事件" description="客户端上报的授权、换课、崩溃等事件会显示在这里。" />
          ) : (
            <div className="space-y-1">
              {data.recentAudits.map((audit) => (
                <ListItem
                  key={audit.id}
                  leading={<Badge tone="tertiary">{audit.eventName}</Badge>}
                  title={audit.instanceName}
                  description={formatRelative(audit.receivedAt)}
                />
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function QuickStat({ label, value, icon }: { label: string; value: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-container-high px-4 py-3">
      {icon}
      <div>
        <div className="text-label-medium text-on-surface-variant">{label}</div>
        <div className="text-title-medium text-on-surface">{value}</div>
      </div>
    </div>
  );
}
