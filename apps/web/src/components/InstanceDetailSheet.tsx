import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Trash2, Pencil, RefreshCw, ScrollText } from 'lucide-react';
import type { GroupDto } from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatRelative, prettyJson } from '../lib/format';
import {
  Badge,
  Button,
  CodeBlock,
  Dialog,
  EmptyState,
  KeyValue,
  LoadingBlock,
  Select,
  SideSheet,
  StatusDot,
  Tabs,
  TextField,
  useSnackbar,
} from './ui';

type Tab = 'overview' | 'audits' | 'uploads';

export function InstanceDetailSheet({
  instanceId,
  groups,
  onClose,
  onCommand,
  canWrite,
}: {
  instanceId: number | null;
  groups: GroupDto[];
  onClose: () => void;
  onCommand: (id: number, label: string) => void;
  canWrite: boolean;
}) {
  const { show } = useSnackbar();
  const { can } = useAuth();
  // 删除实例在后端仅允许 admin，这里与后端对齐（编辑/命令仍为 admin/teacher）
  const canAdmin = can(['admin']);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', note: '', clientId: '', groupId: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pullingLogs, setPullingLogs] = useState(false);

  const detail = useQuery({
    queryKey: ['instance', instanceId],
    queryFn: () => api.instances.detail(instanceId as number),
    enabled: instanceId !== null,
  });

  const audits = useQuery({
    queryKey: ['instance-audits', instanceId],
    queryFn: () => api.instances.audits(instanceId as number, 1, 20),
    enabled: instanceId !== null && tab === 'audits',
  });

  const uploads = useQuery({
    queryKey: ['instance-uploads', instanceId],
    queryFn: () => api.instances.uploads(instanceId as number, 1, 20),
    enabled: instanceId !== null && tab === 'uploads',
  });

  const instance = detail.data;

  const startEdit = () => {
    if (!instance) return;
    setForm({
      name: instance.name,
      note: instance.note,
      clientId: instance.clientId,
      groupId: instance.groupId === null ? '' : String(instance.groupId),
    });
    setEditing(true);
  };

  const save = async () => {
    if (!instance) return;
    try {
      await api.instances.update(instance.id, {
        name: form.name,
        note: form.note,
        clientId: form.clientId,
        groupId: form.groupId ? Number(form.groupId) : null,
      });
      show('实例信息已更新', 'success');
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: ['instance', instance.id] });
      void queryClient.invalidateQueries({ queryKey: ['instances'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    }
  };

  const remove = async () => {
    if (!instance) return;
    try {
      await api.instances.remove(instance.id);
      show('实例已删除', 'success');
      setConfirmDelete(false);
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['instances'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '删除失败', 'error');
    }
  };

  const pullLogs = async () => {
    if (!instance) return;
    setPullingLogs(true);
    try {
      const command = await api.instances.sendCommand(instance.id, { type: 'getClientConfig', payload: { configType: 5 }, note: '拉取运行日志快照' });
      show(
        command.delivered > 0 ? '已下发：客户端回传后可在「客户端上传」中查看日志快照' : '客户端当前离线，命令已记为离线',
        command.delivered > 0 ? 'success' : 'info',
      );
      void queryClient.invalidateQueries({ queryKey: ['commands'] });
      void queryClient.invalidateQueries({ queryKey: ['instance-uploads', instanceId] });
      void queryClient.invalidateQueries({ queryKey: ['uploads'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '下发失败', 'error');
    } finally {
      setPullingLogs(false);
    }
  };

  return (
    <SideSheet
      open={instanceId !== null}
      onClose={onClose}
      title={instance?.name ?? '实例详情'}
      description={instance ? `${instance.clientId || '未设置 ID'} · ${instance.groupName ?? '未分组'}` : undefined}
      width="xl"
      footer={
        instance ? (
          <>
            {canWrite ? (
              <Button variant="text" icon={<Pencil className="size-4" />} onClick={startEdit}>
                编辑
              </Button>
            ) : null}
            {canAdmin ? (
              <Button variant="text" className="text-error" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
                删除
              </Button>
            ) : null}
            {canWrite ? (
              <Button variant="tonal" icon={<ScrollText className="size-4" />} loading={pullingLogs} onClick={pullLogs}>
                拉取运行日志
              </Button>
            ) : null}
            {canWrite ? (
              <Button icon={<Send className="size-4" />} onClick={() => onCommand(instance.id, instance.name)}>
                下发命令
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      {detail.isLoading || !instance ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <StatusDot online={instance.online} label={instance.online ? '在线' : '离线'} />
            <Badge tone="primary">CUID {instance.cuid.slice(0, 8)}</Badge>
            {instance.mac ? <Badge>MAC {instance.mac}</Badge> : null}
            <Button variant="text" size="sm" icon={<RefreshCw className="size-4" />} onClick={() => detail.refetch()}>
              刷新
            </Button>
          </div>

          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            items={[
              { value: 'overview', label: '概览' },
              { value: 'audits', label: '审计事件' },
              { value: 'uploads', label: '上传配置' },
            ]}
          />

          {tab === 'overview' ? (
            <div className="space-y-6">
              <KeyValue
                items={[
                  { label: 'CUID', value: <span className="font-mono text-body-small">{instance.cuid}</span> },
                  { label: '客户端 ID', value: instance.clientId || '—' },
                  { label: 'MAC 地址', value: instance.mac || '—' },
                  { label: '分组', value: instance.groupName ?? '未分组' },
                  { label: '最近在线', value: formatRelative(instance.lastSeenAt) },
                  { label: '注册时间', value: formatDateTime(instance.registeredAt) },
                  { label: '来源地址', value: instance.remoteAddress ?? '—' },
                  { label: '备注', value: instance.note || '—' },
                ]}
              />

              <div>
                <h3 className="mb-2 text-title-medium">数据源版本</h3>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(instance.versions).map(([kind, version]) => (
                    <Badge key={kind} tone={Number(version) > 0 ? 'primary' : 'neutral'}>
                      {kind} v{version}
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-title-medium">生效对象</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-surface-container-high p-4">
                    <div className="text-label-medium text-on-surface-variant">科目（{instance.effective.subjects.length}）</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {instance.effective.subjects.length === 0 ? <span className="text-body-small text-on-surface-variant">无</span> : instance.effective.subjects.map((s) => <Badge key={s.id}>{s.name}</Badge>)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface-container-high p-4">
                    <div className="text-label-medium text-on-surface-variant">时间表（{instance.effective.timelayouts.length}）</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {instance.effective.timelayouts.length === 0 ? <span className="text-body-small text-on-surface-variant">无</span> : instance.effective.timelayouts.map((s) => <Badge key={s.id}>{s.name}</Badge>)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface-container-high p-4">
                    <div className="text-label-medium text-on-surface-variant">课表（{instance.effective.classplans.length}）</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {instance.effective.classplans.length === 0 ? <span className="text-body-small text-on-surface-variant">无</span> : instance.effective.classplans.map((s) => <Badge key={s.id}>{s.name}</Badge>)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface-container-high p-4">
                    <div className="text-label-medium text-on-surface-variant">策略 / 凭据 / 设置 / 组件</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(['policy', 'credentials', 'defaultSettings', 'components'] as const).map((key) => (
                        <Badge key={key} tone={instance.effective[key] ? 'tertiary' : 'neutral'}>
                          {key}：{instance.effective[key]?.name ?? '默认'}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-title-medium">会话（{instance.sessions.length}）</h3>
                {instance.sessions.length === 0 ? (
                  <p className="text-body-small text-on-surface-variant">当前没有活动的命令流会话。</p>
                ) : (
                  <div className="space-y-2">
                    {instance.sessions.map((session) => (
                      <div key={session.sessionId} className="rounded-lg bg-surface-container-high px-4 py-3 text-body-small">
                        <div className="font-mono">{session.sessionId.slice(0, 16)}…</div>
                        <div className="text-on-surface-variant">
                          连接于 {formatDateTime(session.connectedAt)} · 最近心跳 {formatRelative(session.lastPingAt)} · {session.remoteAddress}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'audits' ? (
            audits.isLoading ? (
              <LoadingBlock />
            ) : audits.data && audits.data.items.length > 0 ? (
              <div className="space-y-2">
                {audits.data.items.map((audit) => (
                  <div key={audit.id} className="rounded-lg bg-surface-container-high p-4">
                    <div className="flex items-center justify-between gap-3">
                      <Badge tone="tertiary">{audit.eventName}</Badge>
                      <span className="text-body-small text-on-surface-variant">{formatDateTime(audit.receivedAt)}</span>
                    </div>
                    {audit.payload ? <CodeBlock className="mt-3" content={prettyJson(audit.payload)} maxHeight="12rem" /> : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="暂无审计事件" description="该实例还没有上报任何审计事件。" />
            )
          ) : null}

          {tab === 'uploads' ? (
            uploads.isLoading ? (
              <LoadingBlock />
            ) : uploads.data && uploads.data.items.length > 0 ? (
              <div className="space-y-2">
                {uploads.data.items.map((upload) => (
                  <div key={upload.id} className="rounded-lg bg-surface-container-high p-4">
                    <div className="flex items-center justify-between gap-3">
                      <Badge tone="primary">{upload.configTypeName}</Badge>
                      <span className="text-body-small text-on-surface-variant">{formatDateTime(upload.createdAt)}</span>
                    </div>
                    <CodeBlock className="mt-3" content={prettyJson(upload.parsed ?? upload.payload)} maxHeight="14rem" />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="暂无上传记录" description="通过「获取配置」命令可以让客户端回传设置、档案或日志。" />
            )
          ) : null}
        </div>
      )}

      <Dialog
        open={editing}
        onClose={() => setEditing(false)}
        title="编辑实例"
        footer={
          <>
            <Button variant="text" onClick={() => setEditing(false)}>
              取消
            </Button>
            <Button onClick={save}>保存</Button>
          </>
        }
      >
        <div className="space-y-4">
          <TextField label="名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <TextField label="客户端 ID（ClassIdentity）" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} />
          <Select
            label="分组"
            value={form.groupId}
            onChange={(e) => setForm({ ...form, groupId: e.target.value })}
            options={[{ value: '', label: '未分组' }, ...groups.map((g) => ({ value: String(g.id), label: g.name }))]}
          />
          <TextField label="备注" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
      </Dialog>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="删除实例？"
        description="删除后该终端需要重新加入集控，其历史审计与上传记录会一并移除。"
        size="sm"
        footer={
          <>
            <Button variant="text" onClick={() => setConfirmDelete(false)}>
              取消
            </Button>
            <Button variant="danger" onClick={remove}>
              确认删除
            </Button>
          </>
        }
      />
    </SideSheet>
  );
}
