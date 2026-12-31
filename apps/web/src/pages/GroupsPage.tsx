import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Send, Trash2, Users } from 'lucide-react';
import type { GroupDto } from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { PageHeader } from '../components/layout/PageHeader';
import { CommandDialog, type CommandTarget } from '../components/CommandDialog';
import { Badge, Button, Card, Dialog, EmptyState, IconButton, LoadingBlock, TextField, useSnackbar } from '../components/ui';

const COLORS = ['#3D5AFE', '#00897B', '#F4511E', '#7C4DFF', '#0288D1', '#E91E63', '#2E7D32', '#F57C00'];

export function GroupsPage() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const canWrite = can(['admin', 'teacher']);
  // 删除分组在后端仅允许 admin（与新建/编辑的 admin/teacher 不同），按钮权限与后端对齐
  const canDelete = can(['admin']);
  const groups = useQuery({ queryKey: ['groups'], queryFn: api.groups.list });
  const [editing, setEditing] = useState<Partial<GroupDto> | null>(null);
  const [commandTarget, setCommandTarget] = useState<CommandTarget | null>(null);

  const save = async () => {
    if (!editing) return;
    try {
      if (editing.id) {
        await api.groups.update(editing.id, { name: editing.name, description: editing.description, color: editing.color, sortOrder: editing.sortOrder });
        show('分组已更新', 'success');
      } else {
        await api.groups.create({ name: editing.name ?? '', description: editing.description, color: editing.color, sortOrder: editing.sortOrder });
        show('分组已创建', 'success');
      }
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['groups'] });
      void queryClient.invalidateQueries({ queryKey: ['instances'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    }
  };

  const remove = async (group: GroupDto) => {
    if (!window.confirm(`确定删除分组「${group.name}」？组内实例会变为未分组。`)) return;
    try {
      await api.groups.remove(group.id);
      show('分组已删除', 'success');
      void queryClient.invalidateQueries({ queryKey: ['groups'] });
      void queryClient.invalidateQueries({ queryKey: ['instances'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '删除失败', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Users className="size-6" />}
        title="分组"
        description="按班级、楼栋或用途组织终端；档案与策略可以按分组分发。"
        actions={canWrite ? <Button icon={<Plus className="size-4" />} onClick={() => setEditing({ name: '', description: '', color: COLORS[0], sortOrder: 0 })}>新建分组</Button> : null}
      />

      {groups.isLoading ? (
        <LoadingBlock />
      ) : (groups.data ?? []).length === 0 ? (
        <EmptyState icon={<Users className="size-8" />} title="还没有分组" description="创建分组后，可以按分组下发课表、策略与命令。" />
      ) : (
        <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(groups.data ?? []).map((group) => (
            <Card key={group.id} variant="elevated" padding="lg" className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="size-10 rounded-[14px]" style={{ backgroundColor: group.color }} />
                  <div>
                    <h3 className="text-title-large text-on-surface">{group.name}</h3>
                    <p className="text-body-small text-on-surface-variant">{group.description || '暂无描述'}</p>
                  </div>
                </div>
                <Badge tone="primary">{group.instanceCount} 台</Badge>
              </div>
              {canWrite ? (
                <div className="mt-auto flex items-center justify-end gap-1">
                  <IconButton label="下发命令" onClick={() => setCommandTarget({ type: 'group', ids: [group.id], label: `分组：${group.name}` })}>
                    <Send className="size-4" />
                  </IconButton>
                  <IconButton label="编辑" onClick={() => setEditing(group)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  {canDelete ? (
                    <IconButton label="删除" onClick={() => remove(group)}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  ) : null}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? '编辑分组' : '新建分组'}
        footer={
          <>
            <Button variant="text" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button onClick={save} disabled={!editing?.name?.trim()}>
              保存
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <TextField label="名称" value={editing?.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          <TextField label="描述" value={editing?.description ?? ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
          <div>
            <div className="mb-2 text-label-large text-on-surface-variant">标识色</div>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setEditing({ ...editing, color })}
                  className={`size-9 rounded-full transition-transform hover:scale-110 cursor-pointer ${editing?.color === color ? 'ring-3 ring-primary ring-offset-2 ring-offset-surface' : ''}`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
        </div>
      </Dialog>

      <CommandDialog open={commandTarget !== null} onClose={() => setCommandTarget(null)} target={commandTarget ?? { type: 'all' }} />
    </div>
  );
}
