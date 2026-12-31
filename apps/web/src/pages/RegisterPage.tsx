import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, KeyRound, Ticket, User } from 'lucide-react';
import { ROLE_LABELS } from '@archipelago/shared';
import { api, setToken } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, LoadingBlock, TextField, useSnackbar } from '../components/ui';

export function RegisterPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const { show } = useSnackbar();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const info = useQuery({
    queryKey: ['invitation-info', token],
    queryFn: () => api.auth.invitationInfo(token),
    enabled: Boolean(token),
    retry: false,
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 6) {
      show('密码至少 6 位', 'error');
      return;
    }
    if (password !== confirm) {
      show('两次输入的密码不一致', 'error');
      return;
    }
    setLoading(true);
    try {
      const result = await api.auth.register({ token, username: username.trim(), displayName: displayName.trim() || undefined, password });
      setToken(result.accessToken);
      await refresh();
      show('注册成功，已自动登录', 'success');
      navigate('/', { replace: true });
    } catch (error) {
      show(error instanceof Error ? error.message : '注册失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const invalidReason = !token
    ? '缺少邀请 token，请向管理员索取完整的邀请链接'
    : info.data && !info.data.valid
      ? info.data.reason ?? '邀请链接不可用'
      : info.error instanceof Error
        ? info.error.message
        : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-surface px-4 py-12">
      <div className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-primary-container/60 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-20 size-[28rem] rounded-[64px] bg-tertiary-container/50 blur-2xl" />

      <div className="relative z-10 w-full max-w-lg">
        <div className="mb-6 inline-flex size-16 items-center justify-center rounded-[24px] bg-primary text-on-primary shadow-lg">
          <Activity className="size-8" />
        </div>
        <h1 className="text-display-small text-on-surface">加入集控平台</h1>
        <p className="mt-2 text-body-large text-on-surface-variant">
          {info.data?.organizationName ? `受邀加入 ${info.data.organizationName}` : '使用管理员发来的邀请链接创建账号'}
        </p>

        {info.isLoading ? (
          <div className="mt-8 rounded-2xl bg-surface-container-low p-8 shadow-xl">
            <LoadingBlock label="正在校验邀请链接…" />
          </div>
        ) : invalidReason ? (
          <div className="mt-8 rounded-2xl bg-error-container p-8 text-on-error-container shadow-xl">
            <div className="flex items-start gap-3">
              <Ticket className="mt-0.5 size-5 shrink-0" />
              <div>
                <div className="text-title-medium">邀请链接不可用</div>
                <p className="mt-1 text-body-medium">{invalidReason}</p>
              </div>
            </div>
            <Button variant="text" className="mt-4" onClick={() => navigate('/login')}>
              返回登录
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 rounded-2xl bg-surface-container-low p-8 shadow-xl">
            {info.data ? (
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <span className="text-label-large text-on-surface-variant">受邀角色：</span>
                <span className="rounded-full bg-secondary-container px-3 py-1 text-label-medium text-on-secondary-container">{ROLE_LABELS[info.data.role]}</span>
                {info.data.expiresAt ? <span className="text-label-small text-on-surface-variant">链接有效期至 {new Date(info.data.expiresAt).toLocaleString()}</span> : null}
              </div>
            ) : null}
            <div className="space-y-4">
              <TextField label="用户名" value={username} onChange={(event) => setUsername(event.target.value)} leadingIcon={<User className="size-5" />} autoComplete="username" hint="3–32 位字母、数字、下划线、点或短横线" required />
              <TextField label="显示名称（可选）" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="例如：王老师" />
              <TextField label="密码" type="password" value={password} onChange={(event) => setPassword(event.target.value)} leadingIcon={<KeyRound className="size-5" />} autoComplete="new-password" hint="至少 6 位" required />
              <TextField label="确认密码" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required />
            </div>
            <Button type="submit" size="lg" className="mt-6 w-full" loading={loading}>
              创建账号并登录
            </Button>
            <p className="mt-4 text-center text-label-small text-on-surface-variant">
              已有账号？
              <button type="button" className="ml-1 text-primary underline-offset-2 hover:underline" onClick={() => navigate('/login')}>
                去登录
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
