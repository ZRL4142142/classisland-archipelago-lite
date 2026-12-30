import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  badge?: ReactNode;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  variant = 'primary',
  className,
}: {
  items: Array<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  variant?: 'primary' | 'secondary';
  className?: string;
}) {
  if (variant === 'secondary') {
    return (
      <div role="tablist" className={cn('inline-flex flex-wrap gap-1 rounded-full bg-surface-container-high p-1', className)}>
        {items.map((item) => {
          const selected = item.value === value;
          return (
            <button
              key={item.value}
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(item.value)}
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-4 h-9 text-label-large transition-all duration-200 cursor-pointer',
                selected ? 'bg-surface-container-lowest text-on-surface shadow-xs' : 'text-on-surface-variant hover:text-on-surface',
              )}
            >
              {item.icon}
              {item.label}
              {item.badge}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div role="tablist" className={cn('flex items-center gap-1 border-b border-outline-variant overflow-x-auto', className)}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(item.value)}
            className={cn(
              'relative inline-flex items-center gap-2 px-4 h-12 text-title-small whitespace-nowrap transition-colors cursor-pointer',
              selected ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface',
            )}
          >
            {item.icon}
            {item.label}
            {item.badge}
            {selected ? <span className="absolute inset-x-2 bottom-0 h-1 rounded-t-full bg-primary transition-all duration-300 ease-[var(--ease-emphasized)]" /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  children,
  selected,
  onClick,
  icon,
  tone = 'assist',
  className,
}: {
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  icon?: ReactNode;
  tone?: 'assist' | 'filter' | 'suggestion';
  className?: string;
}) {
  const base =
    tone === 'filter'
      ? selected
        ? 'bg-secondary-container text-on-secondary-container border-transparent'
        : 'border-outline-variant text-on-surface-variant hover:bg-surface-container-high'
      : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:bg-surface-container-high';
  const Component = onClick ? 'button' : 'span';
  return (
    <Component
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 h-8 text-label-large transition-colors duration-200',
        onClick && 'cursor-pointer',
        base,
        className,
      )}
    >
      {icon}
      {children}
    </Component>
  );
}

export function ListItem({
  title,
  description,
  leading,
  trailing,
  onClick,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const Component = onClick ? 'button' : 'div';
  return (
    <Component
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left transition-colors duration-200',
        onClick && 'cursor-pointer hover:bg-surface-container-high',
        className,
      )}
    >
      {leading ? <span className="shrink-0 text-on-surface-variant">{leading}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-large text-on-surface">{title}</span>
        {description ? <span className="block truncate text-body-small text-on-surface-variant">{description}</span> : null}
      </span>
      {trailing ? <span className="shrink-0 text-on-surface-variant">{trailing}</span> : null}
    </Component>
  );
}
