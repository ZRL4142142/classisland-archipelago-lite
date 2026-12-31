/**
 * @archipelago/shared
 * 前后端共享的类型、协议常量与枚举文案。
 * 协议来源：ClassIsland 客户端（Cyrene MSP 2.0.0.0）——
 *   ClassIsland.Shared/Protobuf/**、ClassIsland.Shared/Models/Management/**、ClassIsland.Shared/Models/Profile/**
 */

/* ------------------------------------------------------------------ *
 * 1. Cyrene MSP 协议常量
 * ------------------------------------------------------------------ */

/** gRPC metadata 键（客户端每次调用都会带上） */
export const MSP_METADATA = {
  cuid: 'cuid',
  protocolName: 'protocol_name',
  protocolVersion: 'protocol_version',
  session: 'session',
} as const;

export const PROTOCOL_NAME = 'Cyrene_MSP';
export const PROTOCOL_VERSION = '2.0.0.0';

/** Protobuf Enum.CommandTypes */
export const CommandTypes = {
  DefaultCommand: 0,
  Ping: 10,
  Pong: 11,
  RestartApp: 101,
  SendNotification: 102,
  DataUpdated: 103,
  GetClientConfig: 104,
} as const;
export type CommandType = (typeof CommandTypes)[keyof typeof CommandTypes];

/** Protobuf Enum.Retcode */
export const Retcode = {
  Unspecified: 0,
  Success: 200,
  ServerInternalError: 500,
  InvalidRequest: 404,
  HandshakeClientRejected: 1001,
  Registered: 10001,
  ClientNotFound: 10002,
} as const;
export type RetcodeValue = (typeof Retcode)[keyof typeof Retcode];

/** Protobuf Enum.AuditEvents */
export const AuditEvents = {
  DefaultEvent: 0,
  AuthorizeSuccess: 1,
  AuthorizeFailed: 2,
  AppSettingsUpdated: 4,
  ClassChangeCompleted: 5,
  ClassPlanUpdated: 6,
  TimeLayoutUpdated: 7,
  SubjectUpdated: 8,
  AppCrashed: 9,
  AppStarted: 10,
  AppExited: 11,
  PluginInstalled: 12,
  PluginUninstalled: 13,
} as const;
export type AuditEvent = (typeof AuditEvents)[keyof typeof AuditEvents];

/** Protobuf Enum.ConfigTypes */
export const ConfigTypes = {
  UnspecifiedConfig: 0,
  AppSettings: 1,
  Profile: 2,
  CurrentComponent: 3,
  CurrentAutomation: 4,
  Logs: 5,
  PluginList: 6,
} as const;
export type ConfigType = (typeof ConfigTypes)[keyof typeof ConfigTypes];

export const CONFIG_TYPE_LABELS: Record<number, string> = {
  0: '未指定',
  1: '应用设置',
  2: '档案',
  3: '当前组件',
  4: '当前自动化',
  5: '日志',
  6: '插件列表',
};

export const AUDIT_EVENT_LABELS: Record<number, string> = {
  0: '默认事件',
  1: '授权成功',
  2: '授权失败',
  4: '应用设置已更新',
  5: '换课完成',
  6: '课表已更新',
  7: '时间表已更新',
  8: '科目已更新',
  9: '应用崩溃',
  10: '应用启动',
  11: '应用退出',
  12: '插件已安装',
  13: '插件已卸载',
};

/** ClassIsland.Shared.Enums.ManagementServerKind */
export const ManagementServerKind = { Serverless: 0, ManagementServer: 1 } as const;

/** ClassIsland.Shared.Enums.AuthorizeLevel */
export const AuthorizeLevel = { None: 0, User: 1, Admin: 2 } as const;
export type AuthorizeLevelValue = (typeof AuthorizeLevel)[keyof typeof AuthorizeLevel];

export const AUTHORIZE_LEVEL_LABELS: Record<number, string> = {
  0: '无需认证',
  1: '用户认证',
  2: '管理员认证',
};

/** 客户端支持的集控数据源（清单中的 ReVersionString 字段） */
export const DATA_SOURCE_KINDS = [
  'classplans',
  'timelayouts',
  'subjects',
  'policy',
  'credentials',
  'defaultSettings',
  'components',
] as const;
export type DataSourceKind = (typeof DATA_SOURCE_KINDS)[number];

export const DATA_SOURCE_LABELS: Record<DataSourceKind, string> = {
  classplans: '课表',
  timelayouts: '时间表',
  subjects: '科目',
  policy: '限制策略',
  credentials: '凭据',
  defaultSettings: '默认设置',
  components: '组件设置',
};

/* ------------------------------------------------------------------ *
 * 2. ClassIsland 档案（Profile）JSON 结构 —— 服务端下发给客户端的原始格式
 * ------------------------------------------------------------------ */

export interface CiAttachedObject {
  [key: string]: unknown;
}

export interface CiSubject {
  Name: string;
  Initial: string;
  TeacherName: string;
  IsOutDoor: boolean;
  AttachedObjects: Record<string, CiAttachedObject>;
  IsActive?: boolean;
}

/** TimeType: 0 上课 / 1 课间 / 2 分割线 / 3 行动 */
export interface CiTimeLayoutItem {
  /** TimeSpan 字符串，形如 "08:00:00" */
  StartTime: string;
  EndTime: string;
  TimeType: number;
  IsHideDefault: boolean;
  /** GUID 字符串，空串表示无 */
  DefaultClassId: string;
  BreakName: string;
  ActionSet?: unknown | null;
  AttachedObjects: Record<string, CiAttachedObject>;
  IsActive?: boolean;
  /** 兼容旧版客户端（DateTime 字符串） */
  StartSecond?: string;
  EndSecond?: string;
}

export interface CiTimeLayout {
  Name: string;
  Layouts: CiTimeLayoutItem[];
  IsActivated?: boolean;
  IsActivatedManually?: boolean;
  IsOverlay?: boolean;
  OverlaySourceId?: string | null;
  AttachedObjects: Record<string, CiAttachedObject>;
  IsActive?: boolean;
}

export interface CiClassInfo {
  SubjectId: string;
  IsChangedClass: boolean;
  IsEnabled: boolean;
  AttachedObjects: Record<string, CiAttachedObject>;
  IsActive?: boolean;
}

export interface CiTimeRule {
  /** 0 = 每天；1-7 = 周一至周日 */
  WeekDay: number;
  /** 0 = 不轮换；n = 第 n 周 */
  WeekCountDiv: number;
  WeekCountDivTotal: number;
}

export interface CiClassPlan {
  Name: string;
  TimeLayoutId: string;
  Classes: CiClassInfo[];
  TimeRule: CiTimeRule;
  IsOverlay?: boolean;
  OverlaySourceId?: string | null;
  OverlaySetupTime?: string;
  IsEnabled: boolean;
  AssociatedGroup?: string;
  AttachedObjects: Record<string, CiAttachedObject>;
  IsActive?: boolean;
}

export interface CiClassPlanGroup {
  Name: string;
  IsGlobal: boolean;
}

/** 档案文件格式；下发时只填充对应字典 */
export interface CiProfile {
  Name: string;
  TimeLayouts: Record<string, CiTimeLayout>;
  ClassPlans: Record<string, CiClassPlan>;
  Subjects: Record<string, CiSubject>;
  ClassPlanGroups?: Record<string, CiClassPlanGroup>;
}

export const TIME_TYPE_LABELS: Record<number, string> = {
  0: '上课',
  1: '课间',
  2: '分割线',
  3: '行动',
};

export const WEEK_DAY_LABELS: Record<number, string> = {
  0: '每天',
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
  7: '周日',
};

/* ------------------------------------------------------------------ *
 * 3. 集控清单 / 策略 / 凭据（客户端模型）
 * ------------------------------------------------------------------ */

export interface ReVersionString {
  Value: string | null;
  Version: number;
}

export interface ManagementManifest {
  ClassPlanSource: ReVersionString;
  TimeLayoutSource: ReVersionString;
  SubjectsSource: ReVersionString;
  DefaultSettingsSource: ReVersionString;
  PolicySource: ReVersionString;
  ComponentsSource: ReVersionString;
  CredentialSource: ReVersionString;
  ServerKind: number;
  OrganizationName: string;
  /** 形如 "2.0.0.0"，主版本号必须与客户端核心版本一致 */
  CoreVersion: string;
}

export interface ManagementPolicy {
  DisableProfileClassPlanEditing: boolean;
  DisableProfileTimeLayoutEditing: boolean;
  DisableProfileSubjectsEditing: boolean;
  DisableProfileEditing: boolean;
  DisableSettingsEditing: boolean;
  DisableSplashCustomize: boolean;
  DisableDebugMenu: boolean;
  AllowExitManagement: boolean;
  DisableEasterEggs: boolean;
}

export const DEFAULT_POLICY: ManagementPolicy = {
  DisableProfileClassPlanEditing: false,
  DisableProfileTimeLayoutEditing: false,
  DisableProfileSubjectsEditing: false,
  DisableProfileEditing: false,
  DisableSettingsEditing: false,
  DisableSplashCustomize: false,
  DisableDebugMenu: false,
  AllowExitManagement: true,
  DisableEasterEggs: false,
};

export const POLICY_FIELD_LABELS: Record<keyof ManagementPolicy, string> = {
  DisableProfileClassPlanEditing: '禁止编辑课表',
  DisableProfileTimeLayoutEditing: '禁止编辑时间表',
  DisableProfileSubjectsEditing: '禁止编辑科目',
  DisableProfileEditing: '禁止编辑档案',
  DisableSettingsEditing: '禁止编辑设置',
  DisableSplashCustomize: '禁止自定义启动画面',
  DisableDebugMenu: '禁用调试菜单',
  AllowExitManagement: '允许退出集控',
  DisableEasterEggs: '禁用彩蛋',
};

export interface ManagementCredentialConfig {
  UserCredential: string;
  AdminCredential: string;
  EditAuthorizeSettingsAuthorizeLevel: number;
  ExitManagementAuthorizeLevel: number;
  EditProfileAuthorizeLevel: number;
  EditSettingsAuthorizeLevel: number;
  ExitApplicationAuthorizeLevel: number;
  ChangeLessonsAuthorizeLevel: number;
  EditPolicyAuthorizeLevel: number;
}

export const DEFAULT_CREDENTIALS: ManagementCredentialConfig = {
  UserCredential: '',
  AdminCredential: '',
  EditAuthorizeSettingsAuthorizeLevel: 0,
  ExitManagementAuthorizeLevel: 0,
  EditProfileAuthorizeLevel: 0,
  EditSettingsAuthorizeLevel: 0,
  ExitApplicationAuthorizeLevel: 0,
  ChangeLessonsAuthorizeLevel: 0,
  EditPolicyAuthorizeLevel: 0,
};

export const CREDENTIAL_LEVEL_FIELDS: Array<keyof ManagementCredentialConfig> = [
  'EditAuthorizeSettingsAuthorizeLevel',
  'ExitManagementAuthorizeLevel',
  'EditProfileAuthorizeLevel',
  'EditSettingsAuthorizeLevel',
  'ExitApplicationAuthorizeLevel',
  'ChangeLessonsAuthorizeLevel',
  'EditPolicyAuthorizeLevel',
];

export const CREDENTIAL_LEVEL_LABELS: Record<string, string> = {
  EditAuthorizeSettingsAuthorizeLevel: '修改授权设置',
  ExitManagementAuthorizeLevel: '退出集控',
  EditProfileAuthorizeLevel: '编辑档案',
  EditSettingsAuthorizeLevel: '编辑设置',
  ExitApplicationAuthorizeLevel: '退出应用',
  ChangeLessonsAuthorizeLevel: '换课',
  EditPolicyAuthorizeLevel: '编辑策略',
};

/* ------------------------------------------------------------------ *
 * 4. 命令载荷
 * ------------------------------------------------------------------ */

/** Protobuf Command.SendNotification */
export interface SendNotificationPayload {
  messageMask: string;
  messageContent: string;
  overlayIconLeft: number;
  overlayIconRight: number;
  isEmergency: boolean;
  isSpeechEnabled: boolean;
  isEffectEnabled: boolean;
  isSoundEnabled: boolean;
  isTopmost: boolean;
  durationSeconds: number;
  repeatCounts: number;
}

export const DEFAULT_NOTIFICATION: SendNotificationPayload = {
  messageMask: '集控通知',
  messageContent: '',
  overlayIconLeft: 0,
  overlayIconRight: 0,
  isEmergency: false,
  isSpeechEnabled: true,
  isEffectEnabled: true,
  isSoundEnabled: true,
  isTopmost: false,
  durationSeconds: 5,
  repeatCounts: 1,
};

/** Protobuf Command.GetClientConfig */
export interface GetClientConfigPayload {
  configType: ConfigType;
}

export type ConsoleCommandType = 'notification' | 'restart' | 'dataUpdated' | 'getClientConfig';

export const CONSOLE_COMMAND_LABELS: Record<ConsoleCommandType, string> = {
  notification: '发送通知',
  restart: '重启应用',
  dataUpdated: '通知数据更新',
  getClientConfig: '获取客户端配置',
};

/* ------------------------------------------------------------------ *
 * 5. 管理后台 DTO
 * ------------------------------------------------------------------ */

export type UserRole = 'admin' | 'teacher' | 'viewer';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: '管理员',
  teacher: '教师',
  viewer: '访客',
};

export interface UserDto {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  /** 是否已启用 TOTP 两步验证 */
  totpEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface LoginResponse {
  accessToken: string;
  user: UserDto;
}

/** 已启用两步验证的账号在只提交密码时收到的质询 */
export interface LoginChallenge {
  twoFactorRequired: true;
}

export type LoginResult = LoginResponse | LoginChallenge;

export function isLoginChallenge(result: LoginResult): result is LoginChallenge {
  return (result as LoginChallenge).twoFactorRequired === true;
}

export type ScopeType = 'global' | 'group' | 'instance';

export const SCOPE_LABELS: Record<ScopeType, string> = {
  global: '全部实例',
  group: '指定分组',
  instance: '指定实例',
};

export interface GroupDto {
  id: number;
  name: string;
  description: string;
  color: string;
  sortOrder: number;
  instanceCount: number;
  createdAt: string;
}

export interface InstanceDto {
  id: number;
  cuid: string;
  clientId: string;
  name: string;
  mac: string;
  groupId: number | null;
  groupName: string | null;
  groupColor: string | null;
  online: boolean;
  lastSeenAt: string | null;
  registeredAt: string;
  remoteAddress: string | null;
  note: string;
  /** 该实例当前各数据源版本号 */
  versions: Partial<Record<DataSourceKind, number>>;
  /** 已解析的生效对象数量 */
  effectiveCounts: Partial<Record<DataSourceKind, number>>;
}

export interface InstanceSessionDto {
  sessionId: string;
  connectedAt: string;
  remoteAddress: string;
  lastPingAt: string | null;
}

export interface InstanceDetailDto extends InstanceDto {
  sessions: InstanceSessionDto[];
  effective: {
    subjects: Array<{ id: string; name: string; scopeType: ScopeType; scopeId: string | null }>;
    timelayouts: Array<{ id: string; name: string; scopeType: ScopeType; scopeId: string | null }>;
    classplans: Array<{ id: string; name: string; scopeType: ScopeType; scopeId: string | null }>;
    policy: { id: number; name: string; scopeType: ScopeType; scopeId: string | null } | null;
    credentials: { id: number; name: string; scopeType: ScopeType; scopeId: string | null } | null;
    defaultSettings: { id: number; name: string; scopeType: ScopeType; scopeId: string | null } | null;
    components: { id: number; name: string; scopeType: ScopeType; scopeId: string | null } | null;
  };
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/* ---- 档案对象 ---- */

export interface SubjectDto {
  id: string;
  name: string;
  initial: string;
  teacherName: string;
  isOutDoor: boolean;
  scopeType: ScopeType;
  scopeId: string | null;
  attachedObjects: Record<string, unknown>;
  updatedAt: string;
}

export interface TimeLayoutItemDto {
  startTime: string;
  endTime: string;
  timeType: number;
  isHideDefault: boolean;
  defaultClassId: string;
  breakName: string;
}

export interface TimeLayoutDto {
  id: string;
  name: string;
  scopeType: ScopeType;
  scopeId: string | null;
  items: TimeLayoutItemDto[];
  attachedObjects: Record<string, unknown>;
  updatedAt: string;
}

export interface ClassPlanDto {
  id: string;
  name: string;
  scopeType: ScopeType;
  scopeId: string | null;
  timeLayoutId: string;
  timeRule: CiTimeRule;
  classes: Array<{ subjectId: string; isChangedClass: boolean; isEnabled: boolean }>;
  isEnabled: boolean;
  attachedObjects: Record<string, unknown>;
  updatedAt: string;
}

/* ---- 分发集合（策略 / 凭据 / 默认设置 / 组件） ---- */

export type DistributionKind = 'policy' | 'credentials' | 'defaultSettings' | 'components';

export interface DistributionSetDto<T = unknown> {
  id: number;
  kind: DistributionKind;
  name: string;
  description: string;
  scopeType: ScopeType;
  scopeId: string | null;
  enabled: boolean;
  version: number;
  data: T;
  updatedAt: string;
}

/* ---- 命令 ---- */

export interface CommandTarget {
  type: 'instance' | 'group' | 'all';
  ids?: number[];
}

export interface CommandRequest {
  target: CommandTarget;
  type: ConsoleCommandType;
  payload?: SendNotificationPayload | GetClientConfigPayload | Record<string, never>;
  note?: string;
}

export type CommandDeliveryStatus = 'delivered' | 'offline' | 'failed';

export interface CommandResultDto {
  instanceId: number;
  cuid: string;
  instanceName: string;
  status: CommandDeliveryStatus;
  error: string | null;
}

export interface CommandDto {
  id: number;
  type: ConsoleCommandType;
  payload: unknown;
  targetSummary: string;
  note: string;
  createdBy: string;
  createdAt: string;
  delivered: number;
  failed: number;
  offline: number;
  results: CommandResultDto[];
}

/* ---- 审计与上传 ---- */

export interface AuditLogDto {
  id: number;
  instanceId: number;
  instanceName: string;
  cuid: string;
  event: number;
  eventName: string;
  payload: unknown;
  timestampUtc: number;
  receivedAt: string;
}

export interface ConfigUploadDto {
  id: number;
  instanceId: number;
  instanceName: string;
  cuid: string;
  requestGuid: string;
  configType: number;
  configTypeName: string;
  payload: string;
  parsed: unknown;
  createdAt: string;
}

/* ---- 设置 ---- */

export interface ServerKeyInfoDto {
  keyId: string;
  fingerprint: string;
  publicKey: string;
  createdAt: string;
}

export interface SettingsDto {
  organizationName: string;
  coreVersion: string;
  protocolName: string;
  protocolVersion: string;
  allowUnregisteredClients: boolean;
  httpUrl: string;
  grpcUrl: string;
  serverKey: ServerKeyInfoDto;
  preset: {
    ManagementServerKind: number;
    ManagementServer: string;
    ManagementServerGrpc: string;
    ManifestUrlTemplate: string;
    ClassIdentity: string;
  };
}

export interface DashboardDto {
  instances: { total: number; online: number; offline: number; groups: number };
  commands: { last24h: number; delivered: number; failed: number };
  audits: { last24h: number };
  uploads: { total: number };
  server: {
    organizationName: string;
    coreVersion: string;
    protocolVersion: string;
    httpUrl: string;
    grpcUrl: string;
    keyFingerprint: string;
    uptimeSeconds: number;
  };
  recentCommands: CommandDto[];
  recentAudits: AuditLogDto[];
  onlineInstances: InstanceDto[];
}

/* ---- SSE 事件 ---- */

export type ServerEvent =
  | { type: 'instance.online'; instance: InstanceDto }
  | { type: 'instance.offline'; instance: InstanceDto }
  | { type: 'instance.updated'; instance: InstanceDto }
  | { type: 'instance.registered'; instance: InstanceDto }
  | { type: 'command.sent'; command: CommandDto }
  | { type: 'audit.received'; audit: AuditLogDto }
  | { type: 'upload.received'; upload: ConfigUploadDto }
  | { type: 'versions.bumped'; instanceId: number; kind: DataSourceKind; version: number }
  | { type: 'heartbeat'; at: string };

/* ------------------------------------------------------------------ *
 * 6. MCP（面向 AI 的 MCP 服务器）
 * ------------------------------------------------------------------ */

/* ---- Excel 表格导入（档案对象） ---- */

export interface ExcelImportRowError {
  /** 工作表名：科目 / 时间表 / 课表 */
  sheet: string;
  /** Excel 行号（含表头行，表头为第 1 行） */
  row: number;
  message: string;
}

export interface ExcelImportKindResult {
  created: number;
  updated: number;
  skipped: number;
}

export interface ExcelImportResultDto {
  /** 是否为预览（dryRun）：只校验与统计，不写入数据库 */
  dryRun: boolean;
  scopeType: ScopeType;
  scopeId: string | null;
  /** 工作簿中实际出现并处理的工作表 */
  sheets: { subjects: boolean; timelayouts: boolean; classplans: boolean };
  subjects: ExcelImportKindResult;
  timelayouts: ExcelImportKindResult;
  classplans: ExcelImportKindResult;
  errors: ExcelImportRowError[];
  warnings: ExcelImportRowError[];
}

/** MCP 端点路径（挂在 HTTP 服务上，Streamable HTTP 传输） */
export const MCP_ENDPOINT_PATH = '/api/v1/mcp';

export interface McpInfoDto {
  /** Streamable HTTP 端点，例如 http://host:50050/api/v1/mcp */
  url: string;
  transport: 'streamable-http';
  /** 供 MCP 客户端使用的长期访问令牌（等效管理员） */
  apiKey: string;
  /** 暴露给 AI 的工具名列表 */
  tools: string[];
  /** 可直接粘贴到 MCP 客户端配置里的 JSON 片段 */
  configSnippets: {
    http: string;
    stdio: string;
  };
}

/* ------------------------------------------------------------------ *
 * 7. 运行日志快照 / 两步验证（TOTP）/ 成员邀请 / API Key
 * ------------------------------------------------------------------ */

/** ConfigTypes.Logs */
export const CONFIG_TYPE_LOGS = 5;

export interface LogSnapshotEntry {
  /** 条目序号（从 1 开始） */
  index: number;
  time: string | null;
  /** 归一化后的级别：trace / debug / info / warn / error / fatal，无法识别时为原值 */
  level: string | null;
  source: string | null;
  message: string;
  /** 原始条目（对象条目为其 JSON 字符串） */
  raw: string;
}

export interface LogSnapshotSummary {
  total: number;
  byLevel: Record<string, number>;
}

export interface LogSnapshotDto {
  uploadId: number;
  instanceId: number;
  instanceName: string;
  cuid: string;
  requestGuid: string;
  createdAt: string;
  summary: LogSnapshotSummary;
  entries: LogSnapshotEntry[];
}

const LOG_LEVEL_ALIASES: Record<string, string> = {
  trace: 'trace',
  verbose: 'trace',
  vrb: 'trace',
  debug: 'debug',
  dbug: 'debug',
  info: 'info',
  information: 'info',
  informational: 'info',
  inf: 'info',
  warn: 'warn',
  warning: 'warn',
  wrn: 'warn',
  err: 'error',
  error: 'error',
  fatal: 'fatal',
  critical: 'fatal',
  crit: 'fatal',
  ftl: 'fatal',
};

export function normalizeLogLevel(level: string | null | undefined): string | null {
  if (level === null || level === undefined) return null;
  const raw = String(level).trim();
  if (!raw) return null;
  return LOG_LEVEL_ALIASES[raw.toLowerCase()] ?? raw.toLowerCase();
}

function pickLogField(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

function normalizeLogTime(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{10}$/.test(trimmed)) return new Date(Number(trimmed) * 1000).toISOString();
  if (/^\d{13}$/.test(trimmed)) return new Date(Number(trimmed)).toISOString();
  return trimmed;
}

const LOG_LINE_PATTERNS: RegExp[] = [
  /^\[(?<time>[^\]]+)\]\s*\[(?<level>[A-Za-z]+)\]\s*(?<message>.*)$/,
  /^(?<time>\d{4}[-/]\d{1,2}[-/]\d{1,2}[ T]\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?)\s+\[?(?<level>TRACE|VERBOSE|DEBUG|DBUG|INFO|INFORMATION|WARN|WARNING|ERR|ERROR|FATAL|CRITICAL|FTL)\]?\s+(?<message>.*)$/i,
  /^\[?(?<level>TRACE|VERBOSE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL)\]?[:\s]\s*(?<message>.*)$/i,
];

function parseLogLine(line: string): Omit<LogSnapshotEntry, 'index'> {
  const text = line.trim();
  for (const pattern of LOG_LINE_PATTERNS) {
    const match = pattern.exec(text);
    if (!match?.groups) continue;
    const message = (match.groups.message ?? '').trim();
    return {
      time: normalizeLogTime(match.groups.time ?? null),
      level: normalizeLogLevel(match.groups.level),
      source: null,
      message: message || text,
      raw: text,
    };
  }
  return { time: null, level: null, source: null, message: text, raw: text };
}

function extractLogArray(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  for (const key of ['Logs', 'logs', 'LogEntries', 'logEntries', 'Entries', 'entries', 'Items', 'items', 'Records', 'records', 'Data', 'data']) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  for (const key of ['Logs', 'logs', 'LogEntries', 'logEntries', 'Content', 'content']) {
    if (typeof record[key] === 'string' && (record[key] as string).trim()) {
      return (record[key] as string).split(/\r?\n/);
    }
  }
  return null;
}

/**
 * 把客户端回传的 Logs 载荷解析成结构化日志条目。
 * 兼容：JSON 数组、{ Logs/Entries/Items/...: [...] }、多行文本（含 [时间] [级别] 消息 等常见格式）。
 * 无法解析时退化为单条原文，保证不抛异常。
 */
export function parseLogSnapshot(payload: unknown): LogSnapshotEntry[] {
  let source: unknown = payload;
  if (typeof payload === 'string') {
    const text = payload.trim();
    if (!text) return [];
    try {
      source = JSON.parse(text);
    } catch {
      source = text;
    }
  }
  if (typeof source === 'number' || typeof source === 'boolean' || source === null || source === undefined) {
    return source === null || source === undefined ? [] : [{ index: 1, time: null, level: null, source: null, message: String(source), raw: String(source) }];
  }

  const list = extractLogArray(source);
  const items: unknown[] = list ?? (typeof source === 'string' ? source.split(/\r?\n/) : [source]);
  const entries: LogSnapshotEntry[] = [];
  for (const item of items) {
    if (item === null || item === undefined) continue;
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (!trimmed) continue;
      let entry: Omit<LogSnapshotEntry, 'index'>;
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          entry = objectToLogEntry(obj, trimmed);
        } catch {
          entry = parseLogLine(trimmed);
        }
      } else {
        entry = parseLogLine(trimmed);
      }
      entries.push({ index: entries.length + 1, ...entry });
      continue;
    }
    if (typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const raw = JSON.stringify(item);
      entries.push({ index: entries.length + 1, ...objectToLogEntry(obj, raw) });
    }
  }
  return entries;
}

function objectToLogEntry(obj: Record<string, unknown>, raw: string): Omit<LogSnapshotEntry, 'index'> {
  const message =
    pickLogField(obj, ['Message', 'message', 'RenderedMessage', 'renderedMessage', 'Content', 'content', 'Text', 'text', 'Msg', 'msg', 'Body', 'body']) ?? raw;
  return {
    time: normalizeLogTime(pickLogField(obj, ['Time', 'time', 'Timestamp', 'timestamp', 'DateTime', 'dateTime', 'Date', 'date', 'TimestampUtc', 'timestampUtc'])),
    level: normalizeLogLevel(pickLogField(obj, ['Level', 'level', 'LogLevel', 'logLevel', 'Severity', 'severity', 'Type', 'type'])),
    source: pickLogField(obj, ['Source', 'source', 'Category', 'category', 'Logger', 'logger', 'Module', 'module']),
    message,
    raw,
  };
}

export function summarizeLogEntries(entries: LogSnapshotEntry[]): LogSnapshotSummary {
  const byLevel: Record<string, number> = {};
  for (const entry of entries) {
    const key = entry.level ?? 'unknown';
    byLevel[key] = (byLevel[key] ?? 0) + 1;
  }
  return { total: entries.length, byLevel };
}

/* ---- 两步验证（TOTP） ---- */

export interface TotpSetupDto {
  /** Base32 Secret，可手动输入到身份验证器 */
  secret: string;
  /** otpauth:// 配置链接，可生成二维码或直接粘贴 */
  otpauthUri: string;
}

export interface TotpEnableResultDto {
  /** 一次性恢复码（仅本次返回，请妥善保存） */
  recoveryCodes: string[];
}

/* ---- 成员邀请 ---- */

export type InvitationStatus = 'active' | 'used' | 'expired';

export interface InvitationDto {
  id: number;
  token: string;
  role: UserRole;
  note: string;
  status: InvitationStatus;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  usedAt: string | null;
  usedByUsername: string | null;
}

export interface InvitationCreateRequest {
  role: UserRole;
  note?: string;
  /** 有效小时数，默认 72，范围 1–720；不传用默认 */
  expiresInHours?: number;
}

export interface InvitationInfoDto {
  organizationName: string;
  role: UserRole;
  note: string;
  expiresAt: string | null;
  valid: boolean;
  reason: string | null;
}

export interface RegisterRequest {
  token: string;
  username: string;
  displayName?: string;
  password: string;
}

/* ---- API Key ---- */

export interface ApiKeyDto {
  id: number;
  name: string;
  /** 明文前缀（例如 ak_1a2b3c），用于在列表里辨认 */
  keyPrefix: string;
  role: UserRole;
  isActive: boolean;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface ApiKeyCreateResultDto {
  /** 完整 Key 明文（仅创建 / 轮换时返回一次） */
  apiKey: string;
  record: ApiKeyDto;
}

