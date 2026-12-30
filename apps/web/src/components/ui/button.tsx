import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

type Variant = 'filled' | 'tonal' | 'outlined' | 'text' | 'elevated' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  filled: 'bg-primary text-on-primary hover:brightness-110 shadow-xs',
  tonal: 'bg-secondary-container text-on-secondary-container hover:brightness-95',
  outlined: 'border border-outline text-primary hover:bg-primary/8',
  text: 'text-primary hover:bg-primary/10',
  elevated: 'bg-surface-container-low text-primary shadow-sm hover:shadow-md',
  danger: 'bg-error text-on-error hover:brightness-110',
};

const SIZE: Record<Size, string> = {
  sm: 'h-9 px-4 text-label-large gap-1.5',
  md: 'h-10 px-5 text-label-large gap-2',
  lg: 'h-12 px-6 text-title-medium gap-2.5',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'filled', size = 'md', icon, trailingIcon, loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center rounded-full font-medium select-none',
        'transition-all duration-200 ease-[var(--ease-emphasized)] active:scale-[0.97]',
        'disabled:opacity-45 disabled:pointer-events-none cursor-pointer',
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
      {trailingIcon}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'standard' | 'tonal' | 'outlined' | 'filled';
  size?: 'sm' | 'md' | 'lg';
  label: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = 'standard', size = 'md', label, className, children, ...rest },
  ref,
) {
  const variantClass = {
    standard: 'text-on-surface-variant hover:bg-on-surface/8',
    tonal: 'bg-secondary-container text-on-secondary-container hover:brightness-95',
    outlined: 'border border-outline text-on-surface-variant hover:bg-on-surface/8',
    filled: 'bg-primary text-on-primary hover:brightness-110',
  }[variant];
  const sizeClass = { sm: 'size-8', md: 'size-10', lg: 'size-12' }[size];
  return (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex items-center justify-center rounded-full cursor-pointer',
        'transition-all duration-200 ease-[var(--ease-emphasized)] active:scale-90',
        'disabled:opacity-45 disabled:pointer-events-none',
        variantClass,
        sizeClass,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

export interface FabProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  label?: string;
  size?: 'small' | 'medium' | 'large';
}

export function Fab({ icon, label, size = 'medium', className, ...rest }: FabProps) {
  const sizeClass = {
    small: label ? 'h-10 px-4 rounded-lg' : 'size-10 rounded-md',
    medium: label ? 'h-14 px-5 rounded-lg' : 'size-14 rounded-lg',
    large: label ? 'h-20 px-7 rounded-xl' : 'size-20 rounded-xl',
  }[size];
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-3 bg-primary-container text-on-primary-container',
        'shadow-lg hover:shadow-xl hover:brightness-105 cursor-pointer',
        'transition-all duration-300 ease-[var(--ease-emphasized)] active:scale-95',
        sizeClass,
        className,
      )}
      {...rest}
    >
      {icon}
      {label ? <span className="text-title-medium">{label}</span> : null}
    </button>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export function SegmentedButton<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" className={cn('inline-flex rounded-full border border-outline overflow-hidden', className)}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 px-4 h-10 text-label-large cursor-pointer',
              'transition-colors duration-200 ease-[var(--ease-emphasized)]',
              index > 0 && 'border-l border-outline',
              selected ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface hover:bg-on-surface/6',
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function SplitButton({
  primary,
  secondary,
  className,
}: {
  primary: { label: string; onClick: () => void; icon?: ReactNode; disabled?: boolean };
  secondary: { label: string; onClick: () => void; icon?: ReactNode; disabled?: boolean };
  className?: string;
}) {
  return (
    <div className={cn('inline-flex items-center', className)}>
      <button
        type="button"
        onClick={primary.onClick}
        disabled={primary.disabled}
        className="inline-flex items-center gap-2 h-10 pl-5 pr-4 rounded-l-full bg-primary text-on-primary text-label-large hover:brightness-110 transition-all cursor-pointer disabled:opacity-45"
      >
        {primary.icon}
        {primary.label}
      </button>
      <button
        type="button"
        aria-label={secondary.label}
        title={secondary.label}
        onClick={secondary.onClick}
        disabled={secondary.disabled}
        className="inline-flex items-center justify-center h-10 w-10 rounded-r-full bg-primary text-on-primary border-l border-on-primary/25 hover:brightness-110 transition-all cursor-pointer disabled:opacity-45"
      >
        {secondary.icon}
      </button>
    </div>
  );
}
