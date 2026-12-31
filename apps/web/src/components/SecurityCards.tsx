import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { ROLE_LABELS, type ApiKeyCreateResultDto, type ApiKeyDto, type TotpSetupDto, type UserRole } from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatRelative } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyButton,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  LoadingBlock,
  SectionTitle,
  Select,
  TextField,
  useSnackbar,
  type Column,
} from './ui';

export function TotpCard() {
  const { user, refresh } = useAuth();
  const { show } = useSnackbar();
  const [setup, setSetup] = useState<TotpSetupDto | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      setSetup(await api.auth.totpSetup());
      setCode('');
      setRecoveryCodes(null);
    } catch (error) {
      show(error instanceof Error ? error.message : '开始设置失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const enable = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      show('请输入身份验证器上的 6 位数字', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await api.auth.totpEnable(code.trim());
      setRecoveryCodes(result.recoveryCodes);
      setSetup(null);
      setCode('');
      await refresh();
      show('两步验证已启用', 'success');
    } catch (error) {
      show(error instanceof Error ? error.message : '验证失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      await api.auth.totpDisable(password);
      setDisableOpen(false);
      setPassword('');
      await refresh();
      show('两步验证已停用', 'success');
    } catch (error) {
      show(error instanceof Error ? error.message : '停用失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const enabled = Boolean(user?.totpEnabled);

  return (
    <Card variant="elevated" padding="lg">
      <SectionTitle
        title="两步验证（TOTP）"
        description="启用后，登录除密码外还要输入身份验证器 App 的 6 位动态口令；恢复码用于应急登录，每枚只能使用一次。"
        action={
          enabled ? (
            <Button variant="tonal" onClick={() => setDisableOpen(true)}>
              停用两步验证
            </Button>
          ) : setup ? null : (
            <Button icon={<ShieldCheck className="size-4" />} loading={busy} onClick={start}>
              开始设置
            </Button>
          )
        }
      />

      <div className="mb-4">
        {enabled ? <Badge tone="success">已启用 · 登录需要动态口令</Badge> : <Badge>未启用</Badge>}
      </div>

      {setup ? (
        <div className="space-y-4">
          <p className="rounded-lg bg-secondary-container p-4 text-body-medium text-on-secondary-container">
            在身份验证器 App（Google Authenticator / Microsoft Authenticator / 1Password 等）中选择「手动输入密钥」或粘贴下方的 otpauth 链接，然后输入 App 显示的 6 位验证码完成启用。
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg bg-surface-container-high px-4 py-3">
              <div className="text-label-medium text-on-surface-variant">密钥（Base32）</div>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all font-mono text-body-medium text-on-surface">{setup.secret}</code>
                <CopyButton value={setup.secret} label="复制密钥" />
              </div>
            </div>
            <div className="rounded-lg bg-surface-container-high px-4 py-3">
              <div className="text-label-medium text-on-surface-variant">账号</div>
              <div className="mt-1 font-mono text-body-medium text-on-surface">{user?.username}</div>
              <div className="mt-1 text-label-small text-on-surface-variant">发行方：Archipelago 集控 · 算法 SHA1 · 6 位 · 30 秒</div>
            </div>
          </div>
          <div>
            <div className="mb-2 text-title-small text-on-surface">otpauth 链接</div>
            <CodeBlock content={setup.otpauthUri} maxHeight="8rem" />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-56">
              <TextField
                label="6 位验证码"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                inputMode="numeric"
                placeholder="000000"
              />
            </div>
            <Button icon={<ShieldCheck className="size-4" />} loading={busy} onClick={enable}>
              验证并启用
            </Button>
            <Button variant="text" onClick={() => setSetup(null)}>
              取消
            </Button>
          </div>
        </div>
      ) : null}

      {recoveryCodes ? (
        <div className="space-y-3 rounded-lg bg-error-container p-4 text-on-error-container">
          <div className="text-title-medium">请立即保存以下恢复码（仅显示这一次）</div>
          <p className="text-body-medium">每枚恢复码只能登录一次；如果手机丢失，可用其中一枚登录后重新绑定两步验证。</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {recoveryCodes.map((item) => (
              <code key={item} className="rounded bg-surface/60 px-2 py-1 text-center font-mono text-body-medium">
                {item}
              </code>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <CopyButton value={recoveryCodes.join('\n')} label="复制全部恢复码" />
            <Button variant="text" onClick={() => setRecoveryCodes(null)}>
              我已保存，关闭
            </Button>
          </div>
        </div>
      ) : null}

      {!enabled && !setup && !recoveryCodes ? (
        <p className="text-label-small text-on-surface-variant">
          两步验证基于 TOTP（RFC 6238），不依赖短信也能离线工作。管理员可以要求成员自行在「系统设置」中开启。
        </p>
      ) : null}

      <Dialog
        open={disableOpen}
        onClose={() => setDisableOpen(false)}
        size="sm"
        title="停用两步验证？"
        description="停用后登录只需密码，账号安全性会降低。需要输入当前密码确认。"
        footer={
          <>
            <Button variant="text" onClick={() => setDisableOpen(false)}>
              取消
            </Button>
            <Button variant="danger" loading={busy} onClick={disable}>
              确认停用
            </Button>
          </>
        }
      >
        <TextField label="当前密码" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
      </Dialog>
    </Card>
  );
}

interface KeyDraft {
  name: string;
  role: UserRole;
  expiresInDays: string;
}

const EMPTY_KEY: KeyDraft = { name: '', role: 'viewer', expiresInDays: '' };

export function ApiKeysCard() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const isAdmin = can(['admin']);

  const [draft, setDraft] = useState<KeyDraft | null>(null);
  const [created, setCreated] = useState<ApiKeyCreateResultDto | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyDto | null>(null);
  const [rotateTarget, setRotateTarget] = useState<ApiKeyDto | null>(null);
  const [busy, setBusy] = useState(false);

  const list = useQuery({ queryKey: ['api-keys'], queryFn: api.apiKeys.list, enabled: isAdmin });
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['api-keys'] });

  const create = async () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      show('请填写 Key 名称', 'error');
      return;
    }
    const days = draft.expiresInDays.trim() ? Number(draft.expiresInDays) : undefined;
    if (days !== undefined && (!Number.isFinite(days) || days < 1 || days > 3650)) {
      show('有效期需为 1–3650 天，或留空表示永不过期', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await api.apiKeys.create({ name: draft.name.trim(), role: draft.role, expiresInDays: days });
      setCreated(result);
      setDraft(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '创建失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const rotate = async () => {
    if (!rotateTarget) return;
    setBusy(true);
    try {
      const result = await api.apiKeys.rotate(rotateTarget.id);
      setRotateTarget(null);
      setCreated(result);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '轮换失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await api.apiKeys.revoke(revokeTarget.id);
      show('API Key 已停用', 'success');
      setRevokeTarget(null);
      invalidate();
    } catch (error) {
      show(error instanceof Error ? error.message : '停用失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const columns = useMemo<Array<Column<ApiKeyDto>>>(
    () => [
      {
        key: 'name',
        header: '名称 / 前缀',
        render: (row) => (
          <span>
            <span className="block text-body-medium text-on-surface">{row.name}</span>
            <span className="block font-mono text-label-small text-on-surface-variant">{row.keyPrefix}••••••••</span>
          </span>
        ),
      },
      { key: 'role', header: '角色', render: (row) => <Badge tone={row.role === 'admin' ? 'tertiary' : row.role === 'teacher' ? 'primary' : 'neutral'}>{ROLE_LABELS[row.role]}</Badge> },
      { key: 'status', header: '状态', render: (row) => (row.isActive ? <Badge tone="success">可用</Badge> : <Badge>已停用 / 已过期</Badge>) },
      { key: 'lastUsed', header: '最近使用', render: (row) => formatRelative(row.lastUsedAt) },
      { key: 'expires', header: '过期时间', render: (row) => (row.expiresAt ? formatDateTime(row.expiresAt) : '永不过期') },
      {
        key: 'actions',
        header: '',
        align: 'right',
        render: (row) => (
          <span className="inline-flex items-center gap-1">
            <IconButton label="轮换密钥" size="sm" disabled={!row.isActive} onClick={() => setRotateTarget(row)}>
              <RefreshCw className="size-4" />
            </IconButton>
            <IconButton label="停用" size="sm" disabled={!row.isActive} onClick={() => setRevokeTarget(row)}>
              <Trash2 className="size-4" />
            </IconButton>
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <Card variant="elevated" padding="lg">
      <SectionTitle
        title="API Key（程序化访问）"
        description="为脚本、CI 或第三方集成创建带角色的 API Key：请求时携带 Authorization: Bearer ak_...（或 X-Api-Key），可调用 REST API 与 MCP 端点；服务端只保存哈希，明文仅创建时显示一次。"
        action={
          isAdmin ? (
            <Button icon={<Plus className="size-4" />} onClick={() => setDraft({ ...EMPTY_KEY })}>
              创建 API Key
            </Button>
          ) : (
            <Badge>只读（需要管理员）</Badge>
          )
        }
      />
      {!isAdmin ? null : list.isLoading ? (
        <LoadingBlock label="正在读取 API Key…" />
      ) : (
        <DataTable
          columns={columns}
          rows={list.data ?? []}
          rowKey={(row) => row.id}
          empty={<EmptyState icon={<KeyRound className="size-8" />} title="还没有 API Key" description="创建一把只读或教师角色的 Key，方便脚本和 AI 客户端接入。" />}
        />
      )}

      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title="创建 API Key"
        description="创建后完整密钥只显示一次，请立即复制保存。"
        footer={
          <>
            <Button variant="text" onClick={() => setDraft(null)}>
              取消
            </Button>
            <Button loading={busy} onClick={create}>
              创建
            </Button>
          </>
        }
      >
        {draft ? (
          <div className="space-y-4">
            <TextField label="名称" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="例如：CI 部署脚本 / 监控机器人" />
            <div>
              <Select
                label="角色（决定权限）"
                value={draft.role}
                onChange={(event) => setDraft({ ...draft, role: event.target.value as UserRole })}
                options={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))}
              />
            </div>
            <TextField
              label="有效天数（可选）"
              type="number"
              min={1}
              value={draft.expiresInDays}
              onChange={(event) => setDraft({ ...draft, expiresInDays: event.target.value })}
              hint="留空表示永不过期；到期后自动失效"
            />
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={created !== null}
        onClose={() => setCreated(null)}
        title="请保存你的 API Key（仅显示这一次）"
        description={created ? `「${created.record.name}」 · 角色 ${ROLE_LABELS[created.record.role]}` : undefined}
        footer={
          <Button onClick={() => setCreated(null)}>我已保存</Button>
        }
      >
        {created ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-surface-container-high px-4 py-3">
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all font-mono text-body-medium text-on-surface">{created.apiKey}</code>
                <CopyButton value={created.apiKey} label="复制 Key" />
              </div>
            </div>
            <p className="text-body-small text-on-surface-variant">
              用法：在请求头中携带 <code className="font-mono">Authorization: Bearer &lt;Key&gt;</code>；MCP 端点也可用 <code className="font-mono">X-Api-Key</code>。关闭后将无法再次查看完整密钥，只保留前缀。
            </p>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={rotateTarget !== null}
        onClose={() => setRotateTarget(null)}
        size="sm"
        title="轮换 API Key？"
        description={rotateTarget ? `将为「${rotateTarget.name}」生成新密钥，旧密钥立即失效。` : undefined}
        footer={
          <>
            <Button variant="text" onClick={() => setRotateTarget(null)}>
              取消
            </Button>
            <Button loading={busy} onClick={rotate}>
              确认轮换
            </Button>
          </>
        }
      />

      <Dialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        size="sm"
        title="停用 API Key？"
        description={revokeTarget ? `「${revokeTarget.name}」将立即失效，使用它的脚本或客户端会收到 401。` : undefined}
        footer={
          <>
            <Button variant="text" onClick={() => setRevokeTarget(null)}>
              取消
            </Button>
            <Button variant="danger" loading={busy} onClick={revoke}>
              确认停用
            </Button>
          </>
        }
      />
    </Card>
  );
}
