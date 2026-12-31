import { useMemo, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  CalendarDays,
  FileJson,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  ScrollText,
  Send,
  Settings,
  Share2,
  Sun,
  Upload,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { useTheme } from '../../lib/theme';
import { IconButton } from '../ui';
import { cn } from '../../lib/cn';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  roles?: Array<'admin' | 'teacher' | 'viewer'>;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: '仪表盘', icon: <LayoutDashboard className="size-5" /> },
  { to: '/instances', label: '实例', icon: <Monitor className="size-5" /> },
  { to: '/groups', label: '分组', icon: <Users className="size-5" /> },
  { to: '/profiles', label: '档案', icon: <CalendarDays className="size-5" /> },
  { to: '/distribution', label: '分发', icon: <Share2 className="size-5" /> },
  { to: '/management-files', label: '集控文件', icon: <FileJson className="size-5" /> },
  { to: '/commands', label: '命令', icon: <Send className="size-5" /> },
  { to: '/audits', label: '审计', icon: <ScrollText className="size-5" /> },
  { to: '/uploads', label: '上传', icon: <Upload className="size-5" /> },
  { to: '/users', label: '成员', icon: <UserCog className="size-5" />, roles: ['admin'] },
  { to: '/settings', label: '设置', icon: <Settings className="size-5" /> },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { resolved, setMode } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const items = useMemo(() => NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role))), [user]);
  const currentTitle = items.find((item) => item.to === location.pathname)?.label ?? '集控平台';

  const cycleTheme = () => setMode(resolved === 'dark' ? 'light' : 'dark');

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      {/* 桌面 Navigation Rail */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-20 flex-col items-center gap-2 border-r border-outline-variant bg-surface-container-low py-4 lg:flex">
        <div className="mb-3 flex size-12 items-center justify-center rounded-[18px] bg-primary text-on-primary shadow-sm" title="Archipelago 群岛集控">
          <Activity className="size-6" />
        </div>
        <nav className="flex flex-1 flex-col items-center gap-1.5">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'group flex w-16 flex-col items-center gap-1 rounded-lg py-2 text-center transition-all duration-200 ease-[var(--ease-emphasized)]',
                  isActive ? 'text-on-secondary-container' : 'text-on-surface-variant hover:text-on-surface',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'flex h-8 w-14 items-center justify-center rounded-full transition-all duration-300 ease-[var(--ease-emphasized)]',
                      isActive ? 'bg-secondary-container' : 'group-hover:bg-surface-container-high',
                    )}
                  >
                    {item.icon}
                  </span>
                  <span className="text-label-small">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="flex flex-col items-center gap-2">
          <IconButton label="切换主题" onClick={cycleTheme}>
            {resolved === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </IconButton>
          <IconButton label="退出登录" onClick={logout}>
            <LogOut className="size-5" />
          </IconButton>
        </div>
      </aside>

      {/* 顶部 App Bar */}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-outline-variant bg-surface/85 px-4 backdrop-blur-md lg:pl-24 lg:pr-8">
        <IconButton label="打开导航" className="lg:hidden" onClick={() => setMobileOpen(true)}>
          <Menu className="size-5" />
        </IconButton>
        <div className="flex items-center gap-3">
          <span className="text-title-large text-on-surface">{currentTitle}</span>
          <span className="hidden rounded-full bg-secondary-container px-3 py-1 text-label-small text-on-secondary-container sm:inline-flex">
            Archipelago 集控 · Cyrene MSP 2.0
          </span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <IconButton label="切换主题" className="lg:hidden" onClick={cycleTheme}>
            {resolved === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </IconButton>
          <div className="hidden text-right sm:block">
            <div className="text-label-large text-on-surface">{user?.displayName || user?.username}</div>
            <div className="text-label-small text-on-surface-variant">
              {user?.role === 'admin' ? '管理员' : user?.role === 'teacher' ? '教师' : '访客'}
            </div>
          </div>
          <div className="flex size-10 items-center justify-center rounded-full bg-tertiary-container text-on-tertiary-container text-title-medium">
            {(user?.displayName || user?.username || '?').slice(0, 1).toUpperCase()}
          </div>
        </div>
      </header>

      {/* 移动端抽屉 */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-scrim/50 animate-fade" onClick={() => setMobileOpen(false)} />
          <nav className="relative z-10 flex h-full w-72 flex-col gap-1 bg-surface-container-low p-4 animate-sheet">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-title-large">导航</span>
              <IconButton label="关闭" onClick={() => setMobileOpen(false)}>
                <X className="size-5" />
              </IconButton>
            </div>
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-full px-4 py-3 text-title-small transition-colors',
                    isActive ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant hover:bg-surface-container-high',
                  )
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={logout}
              className="mt-auto flex items-center gap-3 rounded-full px-4 py-3 text-title-small text-error hover:bg-error-container/40 cursor-pointer"
            >
              <LogOut className="size-5" />
              退出登录
            </button>
          </nav>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 pb-24 lg:pl-28 lg:pr-8 lg:py-8">{children}</main>

      {/* 移动端底部导航 */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-outline-variant bg-surface-container py-2 lg:hidden">
        {items.slice(0, 5).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              cn('flex flex-col items-center gap-0.5 px-3 py-1 text-label-small', isActive ? 'text-on-secondary-container' : 'text-on-surface-variant')
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn('flex h-7 w-12 items-center justify-center rounded-full', isActive && 'bg-secondary-container')}>{item.icon}</span>
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
