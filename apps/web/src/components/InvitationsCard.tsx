import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Plus, Trash2 } from 'lucide-react';
import { ROLE_LABELS, type InvitationDto, type UserRole } from '@archipelago/shared';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  SectionTitle,
  Select,
  TextField,
  useSnackbar,
  type Column,
} from './ui';

const STATUS_LABEL: Record<InvitationDto['status'], { label: string; tone: 'success' | 'neutral' | 'error' }> = {
  active: { label: '可用', tone: 'success' },
  used: { label: '已使用', tone: 'neutral' },
  expired: { label: '已过期', tone: 'error' },
};

function inviteLink(token: string): string {
  return `${window.location.origin}/register?token=${encodeURIComponent(token)}`;
}

interface InviteDraft {
  role: UserRole;
  note: string;
  expiresInHours: string;
}

const EMPTY_INVITE: InviteDraft = { role: 'viewer', note: '', expiresInHours: '72' };

export function InvitationsCard() {
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<InviteDraft | null>(null);
  const [created, setCreated] = useState<InvitationDto | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<InvitationDto | null>(null);
  const [busy, setBusy] = useState(false);

  const list = useQuery({ queryKey: ['invitations'], queryFn: api.invitations.list });
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['invitations'] });

  const create = async () => {
    if (!draft) return;
    const hours = draft.expiresInHours.trim() ? Number(draft.expiresInHours) : 72;
    if (!Number.isFinite(hours) || hours < 1 || hours > 720) {
      show('有效期需为 1–720 小时', 'error');
      return;
    }
    setBusy(true);
    try {
      const invitation = await api.invitations.create({ role: draft.role, note: draft.note.trim() || undefined, expiresInHours: hours });
      setCreated(invitation);
      setDraft(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '创建失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await api.invitations.remove(revokeTarget.id);
      show('邀请链接已撤销', 'success');
      setRevokeTarget(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '撤销失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      show(`${label}已复制到剪贴板`, 'success');
    } catch {
      show('复制失败，请手动选择文本', 'error');
    }
  };

  const columns: Array<Column<InvitationDto>> = [
    {
      key: 'role',
      header: '受邀角色',
      render: (row) => (
        <span>
          <Badge tone={row.role === 'admin' ? 'tertiary' : row.role === 'teacher' ? 'primary' : 'neutral'}>{ROLE_LABELS[row.role]}</Badge>
          {row.note ? <span className="ml-2 text-label-small text-on-surface-variant">{row.note}</span> : null}
        </span>
      ),
    },
    { key: 'status', header: '状态', render: (row) => <Badge tone={STATUS_LABEL[row.status].tone}>{STATUS_LABEL[row.status].label}</Badge> },
    { key: 'expires', header: '有效期至', render: (row) => (row.expiresAt ? formatDateTime(row.expiresAt) : '—') },
    { key: 'usedBy', header: '使用者', render: (row) => row.usedByUsername ?? '—' },
    { key: 'created', header: '创建时间', render: (row) => formatDateTime(row.createdAt) },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <span className="inline-flex items-center gap-1">
          {row.status === 'active' ? (
            <IconButton label="复制邀请链接" size="sm" onClick={() => void copy(inviteLink(row.token), '邀请链接')}>
              <Copy className="size-4" />
            </IconButton>
          ) : null}
          {row.status !== 'used' ? (
            <IconButton label="撤销" size="sm" onClick={() => setRevokeTarget(row)}>
              <Trash2 className="size-4" />
            </IconButton>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <Card variant="elevated" padding="lg">
      <SectionTitle
        title="邀请链接（成员自助注册）"
        description="生成带角色的邀请链接发给老师或同事，对方打开后自行设置用户名与密码即可加入，无需管理员代建账号。"
        action={
          <Button icon={<Plus className="size-4" />} onClick={() => setDraft({ ...EMPTY_INVITE })}>
            生成邀请链接
          </Button>
        }
      />
      <DataTable
        columns={columns}
        rows={list.data ?? []}
        rowKey={(row) => row.id}
        loading={list.isLoading}
        empty={<EmptyState icon={<Link2 className="size-8" />} title="还没有邀请链接" description="生成一条邀请链接，发给需要加入集控平台的成员。" />}
      />

      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="生成邀请链接"
        footer={
          <>
            <Button variant="text" onClick={() => setDraft(null)}>
              取消
            </Button>
            <Button loading={busy} onClick={create}>
              生成
            </Button>
          </>
        }
      >
        {draft ? (
          <div className="space-y-4">
            <div>
              <Select
                label="受邀角色"
                value={draft.role}
                onChange={(event) => setDraft({ ...draft, role: event.target.value as UserRole })}
                options={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))}
              />
            </div>
            <TextField label="备注（可选）" value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder="例如：高一班主任王老师" />
            <TextField
              label="有效期（小时）"
              type="number"
              min={1}
              max={720}
              value={draft.expiresInHours}
              onChange={(event) => setDraft({ ...draft, expiresInHours: event.target.value })}
              hint="1–720 小时，默认 72 小时"
            />
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={created !== null}
        onClose={() => setCreated(null)}
        title="邀请链接已生成"
        description={created ? `角色：${ROLE_LABELS[created.role]}${created.expiresAt ? ` · 有效期至 ${formatDateTime(created.expiresAt)}` : ''}` : undefined}
        footer={<Button onClick={() => setCreated(null)}>完成</Button>}
      >
        {created ? (
          <div className="space-y-3">
            <div className="rounded-lg bg-surface-container-high px-4 py-3">
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all font-mono text-body-small text-on-surface">{inviteLink(created.token)}</code>
                <CopyButton value={inviteLink(created.token)} label="复制链接" />
              </div>
            </div>
            <p className="text-body-small text-on-surface-variant">对方打开该链接即可设置用户名和密码加入；链接只能使用一次，过期或被使用后自动失效。</p>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        size="sm"
        title="撤销邀请链接？"
        footer={
          <>
            <Button variant="text" onClick={() => setRevokeTarget(null)}>
              取消
            </Button>
            <Button variant="danger" loading={busy} onClick={revoke}>
              确认撤销
            </Button>
          </>
        }
      />
    </Card>
  );
}
