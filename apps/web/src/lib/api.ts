import type {
  ApiKeyCreateResultDto,
  ApiKeyDto,
  AuditLogDto,
  CiProfile,
  ClassPlanDto,
  CommandDto,
  CommandRequest,
  ConfigUploadDto,
  DashboardDto,
  DistributionKind,
  DistributionSetDto,
  ExcelImportResultDto,
  GroupDto,
  InstanceDetailDto,
  InstanceDto,
  InvitationDto,
  InvitationInfoDto,
  LogSnapshotDto,
  LoginResponse,
  LoginResult,
  McpInfoDto,
  Paginated,
  RegisterRequest,
  ScopeType,
  ServerKeyInfoDto,
  SettingsDto,
  SubjectDto,
  TimeLayoutDto,
  TotpEnableResultDto,
  TotpSetupDto,
  UserDto,
  UserRole,
} from '@archipelago/shared';

export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api/v1';
const TOKEN_KEY = 'archipelago.token';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

function buildUrl(path: string, query?: Query): string {
  const url = `${API_BASE}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function request<T>(path: string, init: RequestInit = {}, query?: Query): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(buildUrl(path, query), { ...init, headers });
  if (response.status === 401 && !path.startsWith('/auth/login')) {
    setToken(null);
    window.dispatchEvent(new CustomEvent('archipelago:unauthorized'));
  }
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'message' in data
        ? String((data as { message: unknown }).message)
        : `请求失败（${response.status}）`;
    throw new ApiError(response.status, message);
  }
  return data as T;
}

const get = <T>(path: string, query?: Query) => request<T>(path, { method: 'GET' }, query);
const post = <T>(path: string, body?: unknown, query?: Query) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }, query);
const patch = <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) });
const put = <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body ?? {}) });
const del = <T>(path: string) => request<T>(path, { method: 'DELETE' });

export interface InstanceListParams {
  search?: string;
  groupId?: number;
  status?: 'online' | 'offline';
  page?: number;
  pageSize?: number;
}

export interface ManagementFileDescriptor {
  kind: string;
  label: string;
  url: string;
  version: number;
  source: 'override' | 'resolved' | 'default';
  content: unknown;
  raw: string;
  bytes: number;
}

export interface ManagementFilesResponse {
  instance: { id: number; cuid: string; clientId: string; name: string; groupId: number | null };
  manifest: { url: string; content: unknown; raw: string };
  files: ManagementFileDescriptor[];
}

export interface ManifestTemplate {
  serverKind: number;
  sources: Record<string, { enabled: boolean; path: string }>;
}

export const api = {
  auth: {
    login: (username: string, password: string, extra?: { totpCode?: string; recoveryCode?: string }) =>
      post<LoginResult>('/auth/login', { username, password, ...extra }),
    me: () => get<UserDto>('/auth/me'),
    changePassword: (oldPassword: string, newPassword: string) => post<void>('/auth/password', { oldPassword, newPassword }),
    register: (body: RegisterRequest) => post<LoginResponse>('/auth/register', body),
    invitationInfo: (token: string) => get<InvitationInfoDto>(`/auth/invitations/${encodeURIComponent(token)}`),
    totpSetup: () => post<TotpSetupDto>('/auth/totp/setup'),
    totpEnable: (code: string) => post<TotpEnableResultDto>('/auth/totp/enable', { code }),
    totpDisable: (password: string) => post<void>('/auth/totp/disable', { password }),
  },
  dashboard: {
    get: () => get<DashboardDto>('/dashboard'),
  },
  instances: {
    list: (params: InstanceListParams = {}) => get<Paginated<InstanceDto>>('/instances', params as Query),
    detail: (id: number) => get<InstanceDetailDto>(`/instances/${id}`),
    create: (body: { clientId: string; name?: string; groupId?: number | null; note?: string }) => post<InstanceDto>('/instances', body),
    update: (id: number, body: { name?: string; note?: string; clientId?: string; groupId?: number | null }) => patch<InstanceDto>(`/instances/${id}`, body),
    remove: (id: number) => del<{ success: boolean }>(`/instances/${id}`),
    audits: (id: number, page = 1, pageSize = 20) => get<Paginated<AuditLogDto>>(`/instances/${id}/audits`, { page, pageSize }),
    uploads: (id: number, page = 1, pageSize = 20) => get<Paginated<ConfigUploadDto>>(`/instances/${id}/uploads`, { page, pageSize }),
    sendCommand: (id: number, body: { type: CommandRequest['type']; payload?: unknown; note?: string }) =>
      post<CommandDto>(`/instances/${id}/commands`, body),
  },
  groups: {
    list: () => get<GroupDto[]>('/groups'),
    create: (body: { name: string; description?: string; color?: string; sortOrder?: number }) => post<GroupDto>('/groups', body),
    update: (id: number, body: { name?: string; description?: string; color?: string; sortOrder?: number }) => patch<GroupDto>(`/groups/${id}`, body),
    remove: (id: number) => del<{ success: boolean }>(`/groups/${id}`),
    sendCommand: (id: number, body: { type: CommandRequest['type']; payload?: unknown; note?: string }) =>
      post<CommandDto>(`/groups/${id}/commands`, body),
  },
  profiles: {
    subjects: {
      list: (filter: { scopeType?: ScopeType; scopeId?: string; search?: string } = {}) => get<SubjectDto[]>('/profiles/subjects', filter as Query),
      create: (body: Partial<SubjectDto>) => post<SubjectDto>('/profiles/subjects', body),
      update: (id: string, body: Partial<SubjectDto>) => patch<SubjectDto>(`/profiles/subjects/${id}`, body),
      remove: (id: string) => del<{ success: boolean }>(`/profiles/subjects/${id}`),
    },
    timelayouts: {
      list: (filter: { scopeType?: ScopeType; scopeId?: string; search?: string } = {}) => get<TimeLayoutDto[]>('/profiles/timelayouts', filter as Query),
      create: (body: Partial<TimeLayoutDto>) => post<TimeLayoutDto>('/profiles/timelayouts', body),
      update: (id: string, body: Partial<TimeLayoutDto>) => patch<TimeLayoutDto>(`/profiles/timelayouts/${id}`, body),
      remove: (id: string) => del<{ success: boolean }>(`/profiles/timelayouts/${id}`),
    },
    classplans: {
      list: (filter: { scopeType?: ScopeType; scopeId?: string; search?: string } = {}) => get<ClassPlanDto[]>('/profiles/classplans', filter as Query),
      create: (body: unknown) => post<ClassPlanDto>('/profiles/classplans', body),
      update: (id: string, body: unknown) => patch<ClassPlanDto>(`/profiles/classplans/${id}`, body),
      remove: (id: string) => del<{ success: boolean }>(`/profiles/classplans/${id}`),
    },
    import: (body: { kind: 'subjects' | 'timelayouts' | 'classplans'; profile: CiProfile; scopeType?: ScopeType; scopeId?: string | null; replace?: boolean }) =>
      post<{ imported: number; replaced: number }>('/profiles/import', body),
    export: (kind: string, ids?: string[]) => get<CiProfile>('/profiles/export', { kind, ids: ids?.join(',') }),
    preview: (instanceId: number, kind: string) => get<CiProfile>('/profiles/preview', { instanceId, kind }),
    /** 解析 Excel 模板（.xlsx）：预览或正式导入科目/时间表/课表 */
    importExcel: (body: { workbook: string; scopeType?: ScopeType; scopeId?: string | null; dryRun?: boolean }) =>
      post<ExcelImportResultDto>('/profiles/import-excel', body),
    /** 下载 Excel 导入模板（带鉴权） */
    excelTemplate: async (): Promise<Blob> => {
      const token = getToken();
      const response = await fetch(buildUrl('/profiles/excel-template'), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        let message = `下载模板失败（${response.status}）`;
        try {
          const data = (await response.json()) as { message?: unknown };
          if (data?.message) message = String(data.message);
        } catch {
          /* ignore */
        }
        throw new ApiError(response.status, message);
      }
      return response.blob();
    },
  },
  distribution: {
    list: (kind: DistributionKind) => get<DistributionSetDto[]>(`/distribution/${kind}`),
    create: (kind: DistributionKind, body: { name: string; description?: string; scopeType: ScopeType; scopeId?: string | null; enabled?: boolean; data?: unknown }) =>
      post<DistributionSetDto>(`/distribution/${kind}`, body),
    update: (kind: DistributionKind, id: number, body: Record<string, unknown>) => patch<DistributionSetDto>(`/distribution/${kind}/${id}`, body),
    remove: (kind: DistributionKind, id: number) => del<{ success: boolean }>(`/distribution/${kind}/${id}`),
    bump: (kind: DistributionKind, id: number) => post<DistributionSetDto>(`/distribution/${kind}/${id}/bump`),
  },
  commands: {
    send: (body: CommandRequest) => post<CommandDto>('/commands', body),
    list: (page = 1, pageSize = 20) => get<Paginated<CommandDto>>('/commands', { page, pageSize }),
  },
  audits: {
    list: (params: { instanceId?: number; event?: number; page?: number; pageSize?: number } = {}) => get<Paginated<AuditLogDto>>('/audits', params as Query),
  },
  uploads: {
    list: (params: { instanceId?: number; configType?: number; page?: number; pageSize?: number } = {}) => get<Paginated<ConfigUploadDto>>('/uploads', params as Query),
    detail: (id: number) => get<ConfigUploadDto>(`/uploads/${id}`),
    logs: (id: number) => get<LogSnapshotDto>(`/uploads/${id}/logs`),
    remove: (id: number) => del<{ success: boolean }>(`/uploads/${id}`),
  },
  invitations: {
    list: () => get<InvitationDto[]>('/invitations'),
    create: (body: { role: UserRole; note?: string; expiresInHours?: number }) => post<InvitationDto>('/invitations', body),
    remove: (id: number) => del<{ success: boolean }>(`/invitations/${id}`),
  },
  apiKeys: {
    list: () => get<ApiKeyDto[]>('/api-keys'),
    create: (body: { name: string; role: UserRole; expiresInDays?: number }) => post<ApiKeyCreateResultDto>('/api-keys', body),
    rotate: (id: number) => post<ApiKeyCreateResultDto>(`/api-keys/${id}/rotate`),
    revoke: (id: number) => del<ApiKeyDto>(`/api-keys/${id}`),
  },
  users: {
    list: () => get<UserDto[]>('/users'),
    create: (body: { username: string; displayName?: string; password: string; role: UserRole; isActive?: boolean }) => post<UserDto>('/users', body),
    update: (id: number, body: { displayName?: string; role?: UserRole; isActive?: boolean; password?: string }) => patch<UserDto>(`/users/${id}`, body),
    remove: (id: number) => del<{ success: boolean }>(`/users/${id}`),
  },
  settings: {
    get: (classIdentity = '') => get<SettingsDto>('/settings', { classIdentity }),
    update: (body: Record<string, unknown>) => patch<SettingsDto>('/settings', body),
    regenerateKey: () => post<ServerKeyInfoDto>('/settings/server-key/regenerate'),
    mcp: () => get<McpInfoDto>('/settings/mcp'),
    regenerateMcpKey: () => post<McpInfoDto>('/settings/mcp/regenerate'),
  },
  managementFiles: {
    template: () => get<ManifestTemplate>('/management-files/template'),
    updateTemplate: (body: Partial<ManifestTemplate>) => patch<ManifestTemplate>('/management-files/template', body),
    describe: (instanceId: number) => get<ManagementFilesResponse>(`/management-files/instances/${instanceId}`),
    save: (instanceId: number, kind: string, content: unknown) => put<ManagementFileDescriptor>(`/management-files/instances/${instanceId}/${kind}`, { content }),
    reset: (instanceId: number, kind: string) => del<ManagementFileDescriptor>(`/management-files/instances/${instanceId}/${kind}`),
    push: (instanceId: number) => post<{ pushed: boolean }>(`/management-files/instances/${instanceId}/push`),
    downloadUrl: (instanceId: number, kind: string) => `${API_BASE}/management-files/instances/${instanceId}/${kind}/download`,
  },
  eventsUrl: () => `${API_BASE}/events?token=${encodeURIComponent(getToken() ?? '')}`,
};

export type { UserRole };
