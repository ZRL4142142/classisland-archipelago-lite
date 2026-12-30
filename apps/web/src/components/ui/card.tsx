import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

type CardVariant = 'elevated' | 'filled' | 'outlined';

const VARIANT: Record<CardVariant, string> = {
  elevated: 'bg-surface-container-low shadow-sm',
  filled: 'bg-surface-container-high',
  outlined: 'bg-surface border border-outline-variant',
};

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export function Card({ variant = 'elevated', interactive, padding = 'md', className, children, ...rest }: CardProps) {
  const pad = { none: '', sm: 'p-4', md: 'p-5', lg: 'p-7' }[padding];
  return (
    <div
      className={cn(
        'rounded-xl',
        VARIANT[variant],
        pad,
        interactive &&
          'cursor-pointer transition-all duration-300 ease-[var(--ease-emphasized)] hover:-translate-y-0.5 hover:shadow-md hover:bg-surface-container',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
  shape = 'a',
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'primary' | 'secondary' | 'tertiary' | 'error';
  shape?: 'a' | 'b';
  className?: string;
}) {
  const toneClass = {
    primary: 'bg-primary-container text-on-primary-container',
    secondary: 'bg-secondary-container text-on-secondary-container',
    tertiary: 'bg-tertiary-container text-on-tertiary-container',
    error: 'bg-error-container text-on-error-container',
  }[tone];
  const shapeClass =
    shape === 'a'
      ? 'rounded-tl-[36px] rounded-br-[36px] rounded-tr-[16px] rounded-bl-[16px]'
      : 'rounded-tr-[36px] rounded-bl-[36px] rounded-tl-[16px] rounded-br-[16px]';
  return (
    <div className={cn('relative overflow-hidden p-6 transition-transform duration-300 ease-[var(--ease-emphasized)] hover:-translate-y-0.5', toneClass, shapeClass, className)}>
      <div className="flex items-start justify-between gap-3">
        <span className="text-title-small opacity-85">{label}</span>
        {icon ? <span className="opacity-80">{icon}</span> : null}
      </div>
      <div className="mt-3 text-display-medium leading-none">{value}</div>
      {hint ? <div className="mt-3 text-body-small opacity-80">{hint}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center py-14 px-6', className)}>
      <div className="relative mb-5 flex size-20 items-center justify-center rounded-[28px] bg-secondary-container text-on-secondary-container">
        {icon}
        <span className="absolute -right-2 -top-2 size-6 rounded-full bg-tertiary-container" />
        <span className="absolute -bottom-1 -left-3 size-4 rounded-full bg-primary-container" />
      </div>
      <h3 className="text-title-large text-on-surface">{title}</h3>
      {description ? <p className="mt-2 max-w-md text-body-medium text-on-surface-variant">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function SectionTitle({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div>
        <h2 className="text-title-large text-on-surface">{title}</h2>
        {description ? <p className="text-body-small text-on-surface-variant mt-0.5">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
