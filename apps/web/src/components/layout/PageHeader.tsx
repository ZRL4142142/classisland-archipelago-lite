import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  actions,
  icon,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-start gap-3">
        {icon ? <span className="mt-1 flex size-11 items-center justify-center rounded-[16px] bg-primary-container text-on-primary-container">{icon}</span> : null}
        <div>
          <h1 className="text-headline-medium text-on-surface">{title}</h1>
          {description ? <p className="mt-1 max-w-2xl text-body-medium text-on-surface-variant">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
