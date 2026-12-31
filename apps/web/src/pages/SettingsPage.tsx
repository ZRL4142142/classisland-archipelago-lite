import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, Eye, EyeOff, KeyRound, RefreshCw, Save, Settings, ShieldAlert, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadJson, downloadText, formatDateTime, prettyJson } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import { ApiKeysCard, TotpCard } from '../components/SecurityCards';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyButton,
  Dialog,
  IconButton,
  KeyValue,
  LoadingBlock,
  SectionTitle,
  SegmentedButton,
  Switch,
  TextField,
  useSnackbar,
} from '../components/ui';

export function SettingsPage() {
  const { can, user } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const isAdmin = can(['admin']);

  const [classIdentity, setClassIdentity] = useState('');
  const [form, setForm] = useState({ organizationName: '', coreVersion: '', allowUnregisteredClients: false, httpUrl: '', grpcUrl: '' });
  const [saving, setSaving] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [passwords, setPasswords] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [mcpClientMode, setMcpClientMode] = useState<'http' | 'stdio'>('http');
  const [showMcpKey, setShowMcpKey] = useState(false);
  const [mcpRegenOpen, setMcpRegenOpen] = useState(false);

  const settings = useQuery({ queryKey: ['settings', classIdentity], queryFn: () => api.settings.get(classIdentity) });
  const mcp = useQuery({ queryKey: ['settings-mcp'], queryFn: api.settings.mcp, enabled: isAdmin });

  useEffect(() => {
    if (!settings.data) return;
    setForm({
      organizationName: settings.data.organizationName,
      coreVersion: settings.data.coreVersion,
      allowUnregisteredClients: settings.data.allowUnregisteredClients,
      httpUrl: settings.data.httpUrl,
      grpcUrl: settings.data.grpcUrl,
    });
  }, [settings.data]);

  const save = async () => {
    setSaving(true);
    try {
      await api.settings.update(form);
      show('设置已保存', 'success');
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const regenerate = async () => {
    setSaving(true);
    try {
      await api.settings.regenerateKey();
      show('服务端密钥已重新生成，所有客户端需要重新握手', 'success');
      setRegenOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '生成失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const regenerateMcpKey = async () => {
    setSaving(true);
    try {
      await api.settings.regenerateMcpKey();
      show('MCP 访问令牌已重新生成，旧令牌立即失效', 'success');
      setMcpRegenOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['settings-mcp'] });
    } catch (error) {
      show(error instanceof Error ? error.message : '生成失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async () => {
    if (passwords.newPassword.length < 6) {
      show('新密码至少 6 位', 'error');
      return;
    }
    if (passwords.newPassword !== passwords.confirm) {
      show('两次输入的新密码不一致', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.auth.changePassword(passwords.oldPassword, passwords.newPassword);
      show('密码已修改', 'success');
      setPasswords({ oldPassword: '', newPassword: '', confirm: '' });
    } catch (error) {
      show(error instanceof Error ? error.message : '修改失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (settings.isLoading || !settings.data) {
    return (
      <div className="space-y-6">
        <PageHeader icon={<Settings className="size-6" />} title="系统设置" />
        <LoadingBlock label="正在读取服务器配置…" />
      </div>
    );
  }

  const data = settings.data;
  const presetJson = prettyJson(data.preset);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Settings className="size-6" />}
        title="系统设置"
        description="集控服务器的身份信息、监听地址、PGP 密钥以及客户端接入预设。"
      />

      <Card variant="elevated" padding="lg">
        <SectionTitle
          title="服务器信息"
          description="OrganizationName 会显示在客户端集控提示中；CoreVersion 的主版本号必须与客户端核心版本一致。"
          action={
            isAdmin ? (
              <Button icon={<Save className="size-4" />} loading={saving} onClick={save}>
                保存修改
              </Button>
            ) : (
              <Badge>只读（需要管理员）</Badge>
            )
          }
        />
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="机构名称（OrganizationName）" value={form.organizationName} disabled={!isAdmin} onChange={(e) => setForm({ ...form, organizationName: e.target.value })} />
          <TextField label="核心版本（CoreVersion）" value={form.coreVersion} disabled={!isAdmin} onChange={(e) => setForm({ ...form, coreVersion: e.target.value })} hint="形如 2.0.0.0，主版本需与客户端一致" />
          <TextField label="HTTP 地址（客户端可访问）" value={form.httpUrl} disabled={!isAdmin} onChange={(e) => setForm({ ...form, httpUrl: e.target.value })} hint="用于拼出清单地址 {host}/api/v1/client/{cuid}/manifest" />
          <TextField label="gRPC 地址" value={form.grpcUrl} disabled={!isAdmin} onChange={(e) => setForm({ ...form, grpcUrl: e.target.value })} hint="客户端握手与命令流使用该地址" />
        </div>
        <div className="mt-4 rounded-lg bg-surface-container-high p-4">
          <Switch
            checked={form.allowUnregisteredClients}
            disabled={!isAdmin}
            onChange={(v) => setForm({ ...form, allowUnregisteredClients: v })}
            label="允许未预登记的客户端加入集控"
            description="关闭后，只有预先登记过 ClassIdentity 的实例才能通过握手。"
          />
        </div>
      </Card>

      <Card variant="elevated" padding="lg">
        <SectionTitle
          title="服务端 PGP 密钥"
          description="客户端握手时用该公钥加密挑战令牌，服务端用私钥解密。重新生成会导致所有已连接客户端需要重新握手。"
          action={
            isAdmin ? (
              <Button variant="tonal" icon={<RefreshCw className="size-4" />} onClick={() => setRegenOpen(true)}>
                重新生成密钥
              </Button>
            ) : null
          }
        />
        <KeyValue
          items={[
            { label: 'Key ID', value: <span className="font-mono text-label-small">{data.serverKey.keyId || '—'}</span> },
            { label: '创建时间', value: formatDateTime(data.serverKey.createdAt) },
            { label: '指纹', value: <span className="font-mono text-label-small break-all">{data.serverKey.fingerprint || '—'}</span> },
            {
              label: '协议',
              value: (
                <span className="flex flex-wrap gap-1.5">
                  <Badge tone="primary">{data.protocolName}</Badge>
                  <Badge tone="tertiary">v{data.protocolVersion}</Badge>
                </span>
              ),
            },
          ]}
        />
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-title-small text-on-surface">公钥（ServerKey.asc）</span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="text"
                icon={<Copy className="size-4" />}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(data.serverKey.publicKey);
                    show('公钥已复制到剪贴板', 'success');
                  } catch {
                    show('复制失败，请手动选择文本', 'error');
                  }
                }}
              >
                复制
              </Button>
              <Button size="sm" variant="text" icon={<Download className="size-4" />} onClick={() => downloadText('ServerKey.asc', data.serverKey.publicKey, 'application/pgp-keys;charset=utf-8')}>
                下载
              </Button>
            </div>
          </div>
          <CodeBlock content={data.serverKey.publicKey} maxHeight="16rem" />
          <p className="mt-2 text-label-small text-on-surface-variant">
            把该公钥放到客户端「集控」配置的 ServerKey.asc 位置，客户端即可验证并加密握手令牌。
          </p>
        </div>
      </Card>

      <Card variant="elevated" padding="lg">
        <SectionTitle
          title="客户端接入预设"
          description="填入要接入的客户端 ClassIdentity，生成可直接复制到 ClassIsland 的集控配置 JSON。"
          action={
            <Button variant="outlined" icon={<RefreshCw className="size-4" />} onClick={() => void settings.refetch()}>
              刷新
            </Button>
          }
        />
        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <TextField label="ClassIdentity（客户端 ID）" value={classIdentity} onChange={(e) => setClassIdentity(e.target.value)} hint="留空则使用占位符 {cuid}，客户端会替换为自身 ID" />
          <div className="flex gap-2 pb-1">
            <Button
              variant="tonal"
              icon={<Copy className="size-4" />}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(presetJson);
                  show('预设 JSON 已复制', 'success');
                } catch {
                  show('复制失败，请手动选择文本', 'error');
                }
              }}
            >
              复制预设
            </Button>
            <Button variant="outlined" icon={<Download className="size-4" />} onClick={() => downloadJson('classisland-management-preset.json', presetJson)}>
              下载
            </Button>
          </div>
        </div>
        <CodeBlock className="mt-4" content={presetJson} maxHeight="20rem" />
        <p className="mt-2 text-label-small text-on-surface-variant">
          在客户端「设置 → 集控」中填入 ManagementServer 与 ManagementServerGrpc，并把服务器地址替换为可访问的局域网地址。
        </p>
      </Card>

      <Card variant="elevated" padding="lg">
        <SectionTitle
          title="MCP 接入（AI 控制台）"
          description="把集控平台作为 Model Context Protocol 服务器接入 AI 客户端（MCode、Claude Desktop、Cursor 等）：AI 可直接查询实例、下发通知与命令、读写集控文件。"
          action={
            isAdmin ? (
              <Button variant="tonal" icon={<RefreshCw className="size-4" />} onClick={() => setMcpRegenOpen(true)}>
                重新生成令牌
              </Button>
            ) : null
          }
        />
        {!isAdmin ? (
          <Badge>只读（需要管理员）</Badge>
        ) : mcp.isLoading || !mcp.data ? (
          <LoadingBlock label="正在读取 MCP 配置…" />
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg bg-surface-container-high px-4 py-3">
                <div className="text-label-medium text-on-surface-variant">MCP 端点（Streamable HTTP，仅 POST）</div>
                <div className="mt-1 flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all font-mono text-body-small text-on-surface">{mcp.data.url}</code>
                  <CopyButton value={mcp.data.url} label="复制端点" />
                </div>
              </div>
              <div className="rounded-lg bg-surface-container-high px-4 py-3">
                <div className="text-label-medium text-on-surface-variant">访问令牌（Authorization: Bearer，等效管理员）</div>
                <div className="mt-1 flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all font-mono text-body-small text-on-surface">
                    {showMcpKey ? mcp.data.apiKey : `${mcp.data.apiKey.slice(0, 12)}••••••••${mcp.data.apiKey.slice(-4)}`}
                  </code>
                  <IconButton label={showMcpKey ? '隐藏令牌' : '显示令牌'} size="sm" onClick={() => setShowMcpKey(value => !value)}>
                    {showMcpKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </IconButton>
                  <CopyButton value={mcp.data.apiKey} label="复制令牌" />
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-title-small text-on-surface">AI 可调用的工具（{mcp.data.tools.length}）</span>
                <SegmentedButton
                  value={mcpClientMode}
                  onChange={setMcpClientMode}
                  options={[
                    { value: 'http', label: 'HTTP 配置' },
                    { value: 'stdio', label: 'stdio 配置' },
                  ]}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {mcp.data.tools.map(tool => (
                  <Badge key={tool} tone="primary">
                    {tool}
                  </Badge>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-label-large text-on-surface-variant">
                {mcpClientMode === 'http' ? '把下面的 JSON 粘贴到支持 Streamable HTTP 的 MCP 客户端配置中' : '只支持 stdio 的客户端：通过仓库内的桥接脚本转发到 HTTP 端点'}
              </p>
              <CodeBlock
                content={mcpClientMode === 'http' ? mcp.data.configSnippets.http : mcp.data.configSnippets.stdio}
                maxHeight="16rem"
              />
            </div>

            <ul className="list-inside list-disc space-y-1 text-label-small text-on-surface-variant">
              <li>
                请求头携带 <code className="font-mono">Authorization: Bearer &lt;令牌&gt;</code>；也支持登录后的 JWT，按用户角色限制写操作（viewer 只能调用只读工具）。
              </li>
              <li>
                AI 可通过 <code className="font-mono">update_management_file</code> / <code className="font-mono">reset_management_file</code> 直接修改或还原实例的集控文件，效果与「集控文件」页面一致。
              </li>
              <li>重新生成令牌后旧令牌立即失效；令牌保存在服务端 app_settings 中。</li>
            </ul>
          </div>
        )}
      </Card>

      <TotpCard />

      <ApiKeysCard />

      <Card variant="elevated" padding="lg">
        <SectionTitle title="修改我的密码" description={user ? `当前账号：${user.username}` : undefined} />
        <div className="grid gap-4 md:grid-cols-3">
          <TextField label="原密码" type="password" value={passwords.oldPassword} onChange={(e) => setPasswords({ ...passwords, oldPassword: e.target.value })} />
          <TextField label="新密码" type="password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} hint="至少 6 位" />
          <TextField label="确认新密码" type="password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} />
        </div>
        <div className="mt-4 flex justify-end">
          <Button icon={<KeyRound className="size-4" />} loading={saving} onClick={changePassword}>
            更新密码
          </Button>
        </div>
      </Card>

      <Dialog
        open={regenOpen}
        onClose={() => setRegenOpen(false)}
        size="sm"
        title="重新生成服务端密钥？"
        description="所有在线客户端会立即断开，需要用新的公钥重新握手才能继续接收集控数据。"
        footer={
          <>
            <Button variant="text" onClick={() => setRegenOpen(false)}>
              取消
            </Button>
            <Button variant="danger" loading={saving} onClick={regenerate}>
              确认重新生成
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 rounded-lg bg-error-container p-4 text-body-medium text-on-error-container">
          <ShieldAlert className="mt-0.5 size-5 shrink-0" />
          <p>请确保你能更新客户端上的 ServerKey.asc，否则客户端将无法完成握手并持续离线。</p>
        </div>
      </Dialog>

      <Dialog
        open={mcpRegenOpen}
        onClose={() => setMcpRegenOpen(false)}
        size="sm"
        title="重新生成 MCP 访问令牌？"
        description="使用旧令牌的 AI 客户端会立即失去访问权限，需要在客户端配置中替换为新令牌。"
        footer={
          <>
            <Button variant="text" onClick={() => setMcpRegenOpen(false)}>
              取消
            </Button>
            <Button variant="danger" loading={saving} onClick={regenerateMcpKey}>
              确认重新生成
            </Button>
          </>
        }
      />
    </div>
  );
}
