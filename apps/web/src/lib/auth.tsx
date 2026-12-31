import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isLoginChallenge, type UserDto } from '@archipelago/shared';
import { api, getToken, setToken } from './api';

interface AuthContextValue {
  user: UserDto | null;
  loading: boolean;
  /** 返回 'ok' 表示登录完成；'two-factor' 表示需要提交动态口令 / 恢复码 */
  login: (username: string, password: string, extra?: { totpCode?: string; recoveryCode?: string }) => Promise<'ok' | 'two-factor'>;
  logout: () => void;
  refresh: () => Promise<void>;
  can: (roles: Array<UserDto['role']>) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      setUser(await api.auth.me());
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => setUser(null);
    window.addEventListener('archipelago:unauthorized', onUnauthorized);
    return () => window.removeEventListener('archipelago:unauthorized', onUnauthorized);
  }, [refresh]);

  const login = useCallback(
    async (username: string, password: string, extra?: { totpCode?: string; recoveryCode?: string }): Promise<'ok' | 'two-factor'> => {
      const result = await api.auth.login(username, password, extra);
      if (isLoginChallenge(result)) return 'two-factor';
      setToken(result.accessToken);
      setUser(result.user);
      return 'ok';
    },
    [],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const can = useCallback((roles: Array<UserDto['role']>) => Boolean(user && roles.includes(user.role)), [user]);

  const value = useMemo<AuthContextValue>(() => ({ user, loading, login, logout, refresh, can }), [user, loading, login, logout, refresh, can]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return context;
}
