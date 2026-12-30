import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  leadingIcon?: ReactNode;
  trailing?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, leadingIcon, trailing, className, id, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn('w-full', className)}>
      <div className="relative">
        {leadingIcon ? <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant">{leadingIcon}</span> : null}
        <input
          ref={ref}
          id={inputId}
          placeholder=" "
          className={cn(
            'peer w-full h-14 rounded-md border bg-surface px-4 text-body-large text-on-surface',
            'placeholder-transparent transition-colors duration-200',
            'focus:border-primary focus:border-2 focus:outline-none',
            error ? 'border-error' : 'border-outline hover:border-on-surface',
            leadingIcon ? 'pl-11' : undefined,
            trailing ? 'pr-11' : undefined,
          )}
          {...rest}
        />
        <label
          htmlFor={inputId}
          className={cn(
            'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-body-large text-on-surface-variant transition-all duration-200 ease-[var(--ease-emphasized)]',
            'peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-label-small peer-focus:text-primary',
            'peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-label-small',
            leadingIcon ? 'left-11' : undefined,
          )}
        >
          {label}
        </label>
        {trailing ? <span className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant">{trailing}</span> : null}
      </div>
      {error ? <p className="mt-1.5 pl-4 text-body-small text-error">{error}</p> : hint ? <p className="mt-1.5 pl-4 text-body-small text-on-surface-variant">{hint}</p> : null}
    </div>
  );
});

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, hint, error, className, id, rows = 4, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn('w-full', className)}>
      <label htmlFor={inputId} className="mb-1.5 block text-label-large text-on-surface-variant">
        {label}
      </label>
      <textarea
        ref={ref}
        id={inputId}
        rows={rows}
        className={cn(
          'w-full rounded-md border bg-surface px-4 py-3 text-body-medium text-on-surface',
          'transition-colors duration-200 focus:border-primary focus:border-2 focus:outline-none',
          error ? 'border-error' : 'border-outline hover:border-on-surface',
        )}
        {...rest}
      />
      {error ? <p className="mt-1.5 text-body-small text-error">{error}</p> : hint ? <p className="mt-1.5 text-body-small text-on-surface-variant">{hint}</p> : null}
    </div>
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: Array<{ value: string | number; label: string }>;
  hint?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, options, hint, className, id, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={cn('w-full', className)}>
      <label htmlFor={selectId} className="mb-1.5 block text-label-large text-on-surface-variant">
        {label}
      </label>
      <select
        ref={ref}
        id={selectId}
        className="h-12 w-full rounded-md border border-outline bg-surface px-3.5 text-body-medium text-on-surface transition-colors hover:border-on-surface focus:border-primary focus:border-2 focus:outline-none"
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <p className="mt-1.5 text-body-small text-on-surface-variant">{hint}</p> : null}
    </div>
  );
});

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn('flex items-start justify-between gap-4', disabled && 'opacity-50')}>
      {label ? (
        <span>
          <span className="block text-body-large text-on-surface">{label}</span>
          {description ? <span className="block text-body-small text-on-surface-variant">{description}</span> : null}
        </span>
      ) : null}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-8 w-13 shrink-0 rounded-full border-2 transition-colors duration-300 ease-[var(--ease-emphasized)] cursor-pointer',
          checked ? 'bg-primary border-primary' : 'bg-surface-container-highest border-outline',
        )}
      >
        <span
          className={cn(
            'absolute top-1/2 flex size-4 -translate-y-1/2 items-center justify-center rounded-full transition-all duration-300 ease-[var(--ease-emphasized)]',
            checked ? 'left-[22px] size-6 bg-on-primary text-primary' : 'left-1 bg-outline',
          )}
        >
          {checked ? <Check className="size-4" /> : null}
        </span>
      </button>
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cn('inline-flex items-center gap-2.5 cursor-pointer select-none', disabled && 'opacity-50')}>
      <span
        onClick={() => !disabled && onChange(!checked)}
        className={cn(
          'flex size-5 items-center justify-center rounded-xs border-2 transition-all duration-200',
          checked ? 'bg-primary border-primary text-on-primary' : 'border-outline bg-transparent',
        )}
      >
        {checked ? <Check className="size-3.5" /> : null}
      </span>
      {label ? <span className="text-body-medium text-on-surface">{label}</span> : null}
    </label>
  );
}

export function RadioGroup<T extends string>({
  value,
  onChange,
  options,
  name,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; description?: string }>;
  name: string;
}) {
  return (
    <div role="radiogroup" className="space-y-2">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              'flex items-start gap-3 rounded-lg border p-3.5 cursor-pointer transition-colors duration-200',
              selected ? 'border-primary bg-primary-container/35' : 'border-outline-variant hover:bg-surface-container-low',
            )}
          >
            <input
              type="radio"
              name={name}
              checked={selected}
              onChange={() => onChange(option.value)}
              className="mt-1 size-4 accent-[var(--md-sys-color-primary)]"
            />
            <span>
              <span className="block text-body-medium text-on-surface">{option.label}</span>
              {option.description ? <span className="block text-body-small text-on-surface-variant">{option.description}</span> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
