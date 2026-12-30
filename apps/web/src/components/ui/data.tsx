import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, ChevronLeft, ChevronRight, Wand2 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { IconButton } from './button';
import { Skeleton } from './feedback';

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  className?: string;
  align?: 'left' | 'right' | 'center';
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  empty,
  onRowClick,
  className,
}: {
  columns: Array<Column<T>>;
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  className?: string;
}) {
  if (loading) {
    return (
      <div className={cn('space-y-2', className)}>
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) return <>{empty}</>;

  return (
    <div className={cn('overflow-x-auto rounded-xl border border-outline-variant', className)}>
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-surface-container-high">
            {columns.map((column) => (
              <th
                key={column.key}
                className={cn(
                  'px-4 py-3 text-label-large text-on-surface-variant whitespace-nowrap',
                  column.align === 'right' && 'text-right',
                  column.align === 'center' && 'text-center',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'border-t border-outline-variant transition-colors duration-150',
                onRowClick ? 'cursor-pointer hover:bg-surface-container-high' : 'hover:bg-surface-container-low',
              )}
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    'px-4 py-3 text-body-medium text-on-surface align-middle',
                    column.align === 'right' && 'text-right',
                    column.align === 'center' && 'text-center',
                    column.className,
                  )}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between gap-3">
      <span className="text-body-small text-on-surface-variant">
        共 {total} 条 · 第 {page} / {pages} 页
      </span>
      <div className="flex items-center gap-1">
        <IconButton label="上一页" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft className="size-5" />
        </IconButton>
        <IconButton label="下一页" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          <ChevronRight className="size-5" />
        </IconButton>
      </div>
    </div>
  );
}

export function CopyButton({ value, label = '复制' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      label={copied ? '已复制' : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          /* ignore */
        }
      }}
    >
      {copied ? <Check className="size-4 text-tertiary" /> : <Copy className="size-4" />}
    </IconButton>
  );
}

export function CodeBlock({ content, className, maxHeight = '24rem' }: { content: string; className?: string; maxHeight?: string }) {
  return (
    <div className={cn('relative rounded-lg bg-surface-container-highest', className)}>
      <div className="absolute right-1.5 top-1.5">
        <CopyButton value={content} />
      </div>
      <pre className="overflow-auto p-4 text-body-small font-mono text-on-surface" style={{ maxHeight }}>
        {content}
      </pre>
    </div>
  );
}

export function JsonEditor({
  value,
  onChange,
  label,
  rows = 14,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  rows?: number;
  error?: string | null;
}) {
  const formatted = useMemo(() => {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return null;
    }
  }, [value]);

  return (
    <div>
      {label ? <div className="mb-1.5 text-label-large text-on-surface-variant">{label}</div> : null}
      <div className="relative">
        <textarea
          value={value}
          rows={rows}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          className={cn(
            'w-full rounded-md border bg-surface px-4 py-3 font-mono text-body-small text-on-surface',
            'focus:border-primary focus:border-2 focus:outline-none',
            error ? 'border-error' : 'border-outline',
          )}
        />
        <button
          type="button"
          onClick={() => formatted && onChange(formatted)}
          disabled={!formatted}
          title="格式化 JSON"
          className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2.5 py-1 text-label-small text-on-surface-variant hover:bg-surface-container-highest disabled:opacity-40 cursor-pointer"
        >
          <Wand2 className="size-3.5" />
          格式化
        </button>
      </div>
      {error ? <p className="mt-1.5 text-body-small text-error">{error}</p> : null}
    </div>
  );
}

export function KeyValue({ items }: { items: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg bg-surface-container-high px-4 py-3">
          <dt className="text-label-medium text-on-surface-variant">{item.label}</dt>
          <dd className="mt-1 text-body-medium text-on-surface break-all">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
