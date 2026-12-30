import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import {
  AUTHORIZE_LEVEL_LABELS,
  CREDENTIAL_LEVEL_FIELDS,
  CREDENTIAL_LEVEL_LABELS,
  POLICY_FIELD_LABELS,
  type ManagementCredentialConfig,
  type ManagementPolicy,
} from '@archipelago/shared';
import { IconButton, Select, Switch, TextField } from './ui';

const POLICY_HINTS: Partial<Record<keyof ManagementPolicy, string>> = {
  DisableProfileEditing: '开启后客户端无法新建、修改或删除档案对象',
  DisableSettingsEditing: '开启后客户端无法修改应用设置',
  AllowExitManagement: '关闭后客户端不能自行退出集控',
  DisableDebugMenu: '隐藏客户端调试菜单',
};

export function PolicyEditor({
  value,
  onChange,
  disabled,
}: {
  value: ManagementPolicy;
  onChange: (value: ManagementPolicy) => void;
  disabled?: boolean;
}) {
  const keys = Object.keys(POLICY_FIELD_LABELS) as Array<keyof ManagementPolicy>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {keys.map((key) => (
        <div key={key} className="rounded-lg bg-surface-container-high p-4">
          <Switch
            checked={Boolean(value[key])}
            onChange={(checked) => onChange({ ...value, [key]: checked })}
            label={POLICY_FIELD_LABELS[key]}
            description={POLICY_HINTS[key]}
            disabled={disabled}
          />
        </div>
      ))}
    </div>
  );
}

export function CredentialsEditor({
  value,
  onChange,
  disabled,
}: {
  value: ManagementCredentialConfig;
  onChange: (value: ManagementCredentialConfig) => void;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const toggle = (
    <IconButton label={visible ? '隐藏凭据' : '显示凭据'} size="sm" onClick={() => setVisible((v) => !v)}>
      {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </IconButton>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="用户凭据"
          type={visible ? 'text' : 'password'}
          value={value.UserCredential ?? ''}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, UserCredential: event.target.value })}
          trailing={toggle}
          hint="留空表示不校验用户凭据"
        />
        <TextField
          label="管理员凭据"
          type={visible ? 'text' : 'password'}
          value={value.AdminCredential ?? ''}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, AdminCredential: event.target.value })}
          hint="留空表示不校验管理员凭据"
        />
      </div>
      <div>
        <p className="mb-2 text-label-large text-on-surface-variant">各操作所需授权级别</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {CREDENTIAL_LEVEL_FIELDS.map((field) => (
            <Select
              key={field}
              label={CREDENTIAL_LEVEL_LABELS[field] ?? field}
              value={String(value[field] ?? 0)}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, [field]: Number(event.target.value) })}
              options={Object.entries(AUTHORIZE_LEVEL_LABELS).map(([level, label]) => ({ value: Number(level), label }))}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
