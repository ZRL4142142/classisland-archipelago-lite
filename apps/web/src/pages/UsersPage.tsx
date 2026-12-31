import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, UserCog } from 'lucide-react';
import { ROLE_LABELS, type UserDto, type UserRole } from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatRelative } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import { InvitationsCard } from '../components/InvitationsCard';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  Select,
  Switch,
  TextField,
  useSnackbar,
  type Column,
} from '../components/ui';

interface Draft {
  id?: number;
  username: string;
  displayName: string;
  password: string;
  role: UserRole;
  isActive: boolean;
}

const EMPTY: Draft = { username: '', displayName: '', password: '', role: 'viewer', isActive: true };

const ROLE_DESC: Record<UserRole, string> = {
  admin: '全部权限，包括用户管理与服务器设置',
  teacher: '可编辑档案、分发与集控文件，可下发命令',
  viewer: '只读查看',
};

export function UsersPage() {
  const { user, can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const isAdmin = can(['admin']);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserDto | null>(null);
  const [saving, setSaving] = useState(false);

  const list = useQuery({ queryKey: ['users'], queryFn: api.users.list, enabled: isAdmin });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['users'] });

  const openEditor = (item?: UserDto) => {
    setDraft(
      item
        ? { id: item.id, username: item.username, displayName: item.displayName, password: '', role: item.role, isActive: item.isActive }
        : { ...EMPTY },
    );
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.id && (!draft.username.trim() || draft.password.length < 6)) {
      show('请填写用户名与至少 6 位的密码', 'error');
      return;
    }
    setSaving(true);
    try {
      if (draft.id) {
        await api.users.update(draft.id, {
          displayName: draft.displayName,
          role: draft.role,
          isActive: draft.isActive,
          ...(draft.password ? { password: draft.password } : {}),
        });
      } else {
        await api.users.create({
          username: draft.username.trim(),
          displayName: draft.displayName || draft.username.trim(),
          password: draft.password,
          role: draft.role,
          isActive: draft.isActive,
        });
      }
      show(draft.id ? '用户已更新' : '用户已创建', 'success');
      setDraft(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.users.remove(deleteTarget.id);
      show('用户已删除', 'success');
      setDeleteTarget(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '删除失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = useMemo<Array<Column<UserDto>>>(
    () => [
      {
        key: 'user',
        header: '用户',
        render: (row) => (
          <span className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-tertiary-container text-title-medium text-on-tertiary-container">
              {(row.displayName || row.username).slice(0, 1).toUpperCase()}
            </span>
            <span>
              <span className="block text-body-large text-on-surface">{row.displayName || row.username}</span>
              <span className="block font-mono text-label-small text-on-surface-variant">{row.username}</span>
            </span>
          </span>
        ),
      },
      { key: 'role', header: '角色', render: (row) => <Badge tone={row.role === 'admin' ? 'tertiary' : row.role === 'teacher' ? 'primary' : 'neutral'}>{ROLE_LABELS[row.role]}</Badge> },
      { key: 'status', header: '状态', render: (row) => (row.isActive ? <Badge tone="success">启用</Badge> : <Badge>已停用</Badge>) },
      { key: '2fa', header: '两步验证', render: (row) => (row.totpEnabled ? <Badge tone="tertiary">已启用</Badge> : <Badge>未启用</Badge>) },
      { key: 'login', header: '最近登录', render: (row) => formatRelative(row.lastLoginAt) },
      { key: 'created', header: '创建时间', render: (row) => formatDateTime(row.createdAt) },
      {
        key: 'actions',
        header: '',
        align: 'right',
        render: (row) => (
          <span className="inline-flex items-center gap-1">
            <IconButton label="编辑" size="sm" onClick={() => openEditor(row)}>
              <Pencil className="size-4" />
            </IconButton>
            <IconButton label="删除" size="sm" disabled={row.id === user?.id} onClick={() => setDeleteTarget(row)}>
              <Trash2 className="size-4" />
            </IconButton>
          </span>
        ),
      },
    ],
    [user?.id],
  );

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader icon={<UserCog className="size-6" />} title="用户管理" description="只有管理员可以管理控制台账号。" />
        <EmptyState icon={<UserCog className="size-8" />} title="需要管理员权限" description="当前账号不是管理员，无法查看用户列表。" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<UserCog className="size-6" />}
        title="成员管理"
        description="维护控制台成员、角色与两步验证状态。角色决定成员能执行哪些操作。"
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => openEditor()}>
            新建用户
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={list.data ?? []}
        rowKey={(row) => row.id}
        loading={list.isLoading}
        empty={<EmptyState icon={<UserCog className="size-8" />} title="还没有用户" description="创建第一个用户以分配控制台权限。" />}
      />

      <InvitationsCard />

      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? '编辑用户' : '新建用户'}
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
          <div className="space-y-4">
            <TextField label="用户名" value={draft.username} disabled={Boolean(draft.id)} onChange={(e) => setDraft({ ...draft, username: e.target.value })} hint="用于登录，创建后不可修改" />
            <TextField label="显示名称" value={draft.displayName} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} />
            <TextField
              label={draft.id ? '新密码（留空则不修改）' : '密码'}
              type="password"
              value={draft.password}
              onChange={(e) => setDraft({ ...draft, password: e.target.value })}
              hint="至少 6 位"
            />
            <div>
              <Select
                label="角色"
                value={draft.role}
                onChange={(e) => setDraft({ ...draft, role: e.target.value as UserRole })}
                options={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))}
                hint={ROLE_DESC[draft.role]}
              />
            </div>
            <div className="rounded-lg bg-surface-container-high p-4">
              <Switch checked={draft.isActive} onChange={(v) => setDraft({ ...draft, isActive: v })} label="启用账号" description="停用后该用户无法登录控制台" />
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title="删除用户？"
        description={deleteTarget ? `将删除用户「${deleteTarget.displayName || deleteTarget.username}」，其历史操作记录仍会保留。` : undefined}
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
