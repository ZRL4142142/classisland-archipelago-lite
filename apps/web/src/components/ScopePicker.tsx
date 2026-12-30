import type { GroupDto, InstanceDto, ScopeType } from '@archipelago/shared';
import { SegmentedButton, Select } from './ui';

export interface ScopeValue {
  scopeType: ScopeType;
  scopeId: string | null;
}

export function ScopePicker({
  value,
  onChange,
  groups,
  instances,
}: {
  value: ScopeValue;
  onChange: (value: ScopeValue) => void;
  groups: GroupDto[];
  instances: InstanceDto[];
}) {
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 text-label-large text-on-surface-variant">分发范围</div>
        <SegmentedButton<ScopeType>
          value={value.scopeType}
          onChange={(scopeType) => onChange({ scopeType, scopeId: null })}
          options={[
            { value: 'global', label: '全部实例' },
            { value: 'group', label: '指定分组' },
            { value: 'instance', label: '指定实例' },
          ]}
        />
      </div>
      {value.scopeType === 'group' ? (
        <Select
          label="分组"
          value={value.scopeId ?? ''}
          onChange={(event) => onChange({ scopeType: 'group', scopeId: event.target.value || null })}
          options={[{ value: '', label: '请选择分组' }, ...groups.map((g) => ({ value: String(g.id), label: g.name }))]}
        />
      ) : null}
      {value.scopeType === 'instance' ? (
        <Select
          label="实例"
          value={value.scopeId ?? ''}
          onChange={(event) => onChange({ scopeType: 'instance', scopeId: event.target.value || null })}
          options={[{ value: '', label: '请选择实例' }, ...instances.map((i) => ({ value: i.cuid, label: `${i.name}（${i.clientId || i.cuid.slice(0, 8)}）` }))]}
        />
      ) : null}
    </div>
  );
}

export function scopeLabel(value: { scopeType: ScopeType; scopeId: string | null }, groups: GroupDto[], instances: InstanceDto[]): string {
  if (value.scopeType === 'global') return '全部实例';
  if (value.scopeType === 'group') return `分组：${groups.find((g) => String(g.id) === value.scopeId)?.name ?? value.scopeId}`;
  return `实例：${instances.find((i) => i.cuid === value.scopeId)?.name ?? value.scopeId}`;
}
