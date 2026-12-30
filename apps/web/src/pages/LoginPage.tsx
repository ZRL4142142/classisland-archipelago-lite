import { useState } from 'react';
import { Activity, KeyRound, User } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Button, TextField, useSnackbar } from '../components/ui';
import { SEED_PRESETS, useTheme } from '../lib/theme';

export function LoginPage() {
  const { login } = useAuth();
  const { show } = useSnackbar();
  const { seed, setSeed } = useTheme();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      await login(username, password);
      show('登录成功', 'success');
    } catch (error) {
      show(error instanceof Error ? error.message : '登录失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-surface px-4 py-12">
      {/* Expressive 几何装饰 */}
      <div className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-primary-container/60 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-20 size-[28rem] rounded-[64px] bg-tertiary-container/50 blur-2xl" />

      <div className="relative z-10 grid w-full max-w-4xl gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div className="hidden lg:block">
          <div className="mb-6 inline-flex size-16 items-center justify-center rounded-[24px] bg-primary text-on-primary shadow-lg">
            <Activity className="size-8" />
          </div>
          <h1 className="text-display-small text-on-surface">Archipelago 群岛集控</h1>
          <p className="mt-4 max-w-md text-body-large text-on-surface-variant">
            集中管理全校的 ClassIsland 终端：下发课表与策略、推送通知、查看在线状态与审计日志。
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            {SEED_PRESETS.map((preset) => (
              <button
                key={preset.hex}
                type="button"
                onClick={() => setSeed(preset.hex)}
                title={preset.name}
                className={`size-9 rounded-full transition-transform duration-300 ease-[var(--ease-emphasized)] hover:scale-110 cursor-pointer ${seed === preset.hex ? 'ring-3 ring-primary ring-offset-2 ring-offset-surface' : ''}`}
                style={{ backgroundColor: preset.hex }}
              />
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="rounded-2xl bg-surface-container-low p-8 shadow-xl">
          <h2 className="text-headline-small text-on-surface">登录</h2>
          <p className="mt-1 text-body-medium text-on-surface-variant">使用集控平台账号登录</p>
          <div className="mt-6 space-y-4">
            <TextField
              label="用户名"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              leadingIcon={<User className="size-5" />}
              autoComplete="username"
              required
            />
            <TextField
              label="密码"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              leadingIcon={<KeyRound className="size-5" />}
              autoComplete="current-password"
              required
            />
          </div>
          <Button type="submit" size="lg" className="mt-6 w-full" loading={loading}>
            登录
          </Button>
        </form>
      </div>
    </div>
  );
}
