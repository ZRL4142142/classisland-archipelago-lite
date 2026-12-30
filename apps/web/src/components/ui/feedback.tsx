import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { IconButton } from './button';

/* ---------- Snackbar ---------- */

interface SnackbarItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface SnackbarContextValue {
  show: (message: string, tone?: SnackbarItem['tone']) => void;
}

const SnackbarContext = createContext<SnackbarContextValue | null>(null);

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<SnackbarItem[]>([]);

  const show = useCallback((message: string, tone: SnackbarItem['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => setItems((prev) => prev.filter((item) => item.id !== id)), 4200);
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2 px-4">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              'pointer-events-auto flex items-center gap-3 rounded-md px-4 py-3 shadow-lg animate-rise min-w-[280px] max-w-lg',
              item.tone === 'error' ? 'bg-error-container text-on-error-container' : 'bg-inverse-surface text-inverse-on-surface',
            )}
          >
            <span className="text-body-medium flex-1">{item.message}</span>
            <IconButton label="关闭" size="sm" onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))} className="text-current">
              <X className="size-4" />
            </IconButton>
          </div>
        ))}
      </div>
    </SnackbarContext.Provider>
  );
}

export function useSnackbar(): SnackbarContextValue {
  const context = useContext(SnackbarContext);
  if (!context) throw new Error('useSnackbar 必须在 SnackbarProvider 内使用');
  return context;
}

/* ---------- Dialog ---------- */

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-scrim/50 animate-fade" onClick={onClose} />
      <div role="dialog" aria-modal className={cn('relative z-10 w-full rounded-2xl bg-surface-container-high p-6 shadow-2xl animate-dialog max-h-[88vh] flex flex-col', width)}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-headline-small text-on-surface">{title}</h2>
            {description ? <p className="mt-1 text-body-medium text-on-surface-variant">{description}</p> : null}
          </div>
          <IconButton label="关闭" onClick={onClose}>
            <X className="size-5" />
          </IconButton>
        </div>
        <div className="mt-5 overflow-y-auto pr-1 flex-1">{children}</div>
        {footer ? <div className="mt-6 flex items-center justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ---------- SideSheet ---------- */

export function SideSheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 'lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const widthClass = { md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl' }[width];
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-scrim/40 animate-fade" onClick={onClose} />
      <aside className={cn('relative z-10 flex h-full w-full flex-col bg-surface-container-low shadow-2xl animate-sheet', widthClass)}>
        <header className="flex items-start justify-between gap-4 border-b border-outline-variant px-6 py-5">
          <div>
            <h2 className="text-headline-small text-on-surface">{title}</h2>
            {description ? <p className="mt-1 text-body-medium text-on-surface-variant">{description}</p> : null}
          </div>
          <IconButton label="关闭" onClick={onClose}>
            <X className="size-5" />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? <footer className="border-t border-outline-variant px-6 py-4 flex items-center justify-end gap-2">{footer}</footer> : null}
      </aside>
    </div>
  );
}

/* ---------- 小组件 ---------- */

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'primary' | 'tertiary' | 'error' | 'success';
  className?: string;
}) {
  const toneClass = {
    neutral: 'bg-surface-container-highest text-on-surface-variant',
    primary: 'bg-primary-container text-on-primary-container',
    tertiary: 'bg-tertiary-container text-on-tertiary-container',
    error: 'bg-error-container text-on-error-container',
    success: 'bg-tertiary-container text-on-tertiary-container',
  }[tone];
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-label-small', toneClass, className)}>{children}</span>;
}

export function StatusDot({ online, label }: { online: boolean; label?: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative flex size-2.5">
        {online ? <span className="absolute inset-0 rounded-full bg-tertiary animate-pulse-dot" /> : null}
        <span className={cn('relative size-2.5 rounded-full', online ? 'bg-tertiary' : 'bg-outline')} />
      </span>
      {label ? <span className={cn('text-label-medium', online ? 'text-on-surface' : 'text-on-surface-variant')}>{label}</span> : null}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn('size-6 animate-arc', className)} viewBox="0 0 48 48" fill="none" aria-label="加载中">
      <circle cx="24" cy="24" r="18" stroke="currentColor" strokeOpacity="0.18" strokeWidth="5" />
      <path d="M24 6a18 18 0 0 1 18 18" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-surface-container-highest', className)}>
      <div className="h-full rounded-full bg-primary transition-all duration-500 ease-[var(--ease-emphasized)]" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-surface-container-highest', className)} />;
}

export function LoadingBlock({ label = '正在加载…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-on-surface-variant">
      <Spinner />
      <span className="text-body-medium">{label}</span>
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl bg-error-container p-6 text-on-error-container">
      <p className="text-title-medium">出错了</p>
      <p className="mt-1 text-body-medium">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-4 rounded-full bg-on-error-container px-4 py-2 text-label-large text-error-container cursor-pointer">
          重试
        </button>
      ) : null}
    </div>
  );
}
