# Archipelago 群岛集控 · API 契约

所有接口以 `/api/v1` 为前缀，JSON 编码，时间为 ISO 字符串。
除「客户端接口」与公开的登录 / 注册 / 邀请信息接口外，其余接口需要 `Authorization: Bearer <accessToken>`；也可以使用 `Authorization: Bearer ak_...`（API Key，角色由 Key 决定）。

类型定义全部位于 `packages/shared/src/index.ts`（`@archipelago/shared`），前端直接引用，不要重复定义。

## 1. 认证

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/login` | body `{ username, password, totpCode?, recoveryCode? }` → `LoginResponse`；账号启用两步验证且未带验证码时返回 `{ twoFactorRequired: true }`（HTTP 200） |
| GET | `/auth/me` | → `UserDto`（含 `totpEnabled`） |
| POST | `/auth/password` | body `{ oldPassword, newPassword }` → 204 |
| GET | `/auth/invitations/:token` | 公开：校验邀请链接 → `InvitationInfoDto`（组织名称、角色、是否有效与原因） |
| POST | `/auth/register` | 公开：body `{ token, username, displayName?, password }` → 自动登录的 `LoginResponse` |
| POST | `/auth/totp/setup` | 生成待确认的 TOTP 密钥 → `{ secret, otpauthUri }` |
| POST | `/auth/totp/enable` | body `{ code }` → 启用并返回一次性恢复码 `{ recoveryCodes }` |
| POST | `/auth/totp/disable` | body `{ password }` → 204 停用并清空密钥与恢复码 |

角色：`admin`（全部权限）、`teacher`（只读 + 档案/分发/命令）、`viewer`（只读）。
权限不足返回 403；未登录返回 401。

## 2. 仪表盘

`GET /dashboard` → `DashboardDto`（统计、服务器信息、最近命令、最近审计、在线实例）。

## 3. 实例

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/instances` | 查询参数 `search`、`groupId`、`status`（`online`/`offline`）、`page`、`pageSize` → `Paginated<InstanceDto>` |
| GET | `/instances/:id` | → `InstanceDetailDto`（含会话与生效对象） |
| PATCH | `/instances/:id` | body `{ name?, note?, groupId?, clientId? }` → `InstanceDto` |
| DELETE | `/instances/:id` | 204（同时注销会话） |
| GET | `/instances/:id/audits` | → `Paginated<AuditLogDto>` |
| GET | `/instances/:id/uploads` | → `Paginated<ConfigUploadDto>` |
| POST | `/instances/:id/commands` | body `{ type, payload, note? }` → `CommandDto` |

## 4. 分组

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/groups` | → `GroupDto[]` |
| POST | `/groups` | body `{ name, description?, color?, sortOrder? }` → `GroupDto` |
| PATCH | `/groups/:id` | 同上（部分字段） |
| DELETE | `/groups/:id` | 204（组内实例变为未分组） |
| POST | `/groups/:id/commands` | body `{ type, payload, note? }` → `CommandDto` |

## 5. 档案（课表 / 时间表 / 科目）

三类对象各自 CRUD，`id` 为 GUID 字符串。`scopeType` + `scopeId` 表示分发范围：
`global`（全部实例）、`group`（指定分组）、`instance`（指定实例）。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/profiles/subjects` | 查询 `scopeType`、`scopeId`、`search` → `SubjectDto[]` |
| POST | `/profiles/subjects` | body `SubjectDto`（无 id 时服务端生成） |
| PATCH | `/profiles/subjects/:id` | 部分字段 |
| DELETE | `/profiles/subjects/:id` | 204 |
| GET/POST/PATCH/DELETE | `/profiles/timelayouts[/:id]` | `TimeLayoutDto` |
| GET/POST/PATCH/DELETE | `/profiles/classplans[/:id]` | `ClassPlanDto` |
| POST | `/profiles/import` | body `{ kind: 'subjects'|'timelayouts'|'classplans', profile: CiProfile, scopeType, scopeId, replace? }` → 导入数量 |
| GET | `/profiles/export` | 查询 `kind`、`ids`（逗号分隔，可空）→ `CiProfile` |
| GET | `/profiles/preview` | 查询 `instanceId`、`kind` → 该实例实际收到的 `CiProfile`（调试用） |
| GET | `/profiles/excel-template` | 下载 Excel 导入模板（`.xlsx`，含 科目 / 时间表 / 课表 示例与填写说明） |
| POST | `/profiles/import-excel` | body `{ workbook（.xlsx base64，解码后上限 8 MB；JSON 请求体上限 16 MB）, scopeType?, scopeId?, dryRun? }` → `ExcelImportResultDto`；规范见 [docs/EXCEL.md](EXCEL.md) |

## 6. 分发集合（策略 / 凭据 / 默认设置 / 组件）

`kind` ∈ `policy` | `credentials` | `defaultSettings` | `components`。
`data` 分别是 `ManagementPolicy`、`ManagementCredentialConfig`、应用设置 JSON、组件设置 JSON。
同一实例命中多个集合时按 `instance` > `group` > `global` 取第一个 `enabled` 的集合。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/distribution/:kind` | → `DistributionSetDto[]` |
| POST | `/distribution/:kind` | body `{ name, description?, scopeType, scopeId, enabled?, data }` |
| PATCH | `/distribution/:kind/:id` | 部分字段；`data` 变化会自动 `version + 1` |
| DELETE | `/distribution/:kind/:id` | 204 |
| POST | `/distribution/:kind/:id/bump` | 手动 `version + 1` |

## 7. 命令

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/commands` | body `CommandRequest`（`target: { type: 'instance'|'group'|'all', ids? }`）→ `CommandDto` |
| GET | `/commands` | 查询 `page`、`pageSize` → `Paginated<CommandDto>` |

`type` 与 `payload`：
- `notification` → `SendNotificationPayload`
- `restart` → 无载荷
- `dataUpdated` → 无载荷（客户端重新拉取清单）
- `getClientConfig` → `{ configType: ConfigType }`（客户端通过 ConfigUpload 回传）

## 8. 审计与上传

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/audits` | 查询 `instanceId`、`event`、`page`、`pageSize` → `Paginated<AuditLogDto>` |
| GET | `/uploads` | 查询 `instanceId`、`configType`、`page`、`pageSize` → `Paginated<ConfigUploadDto>` |
| GET | `/uploads/:id` | → `ConfigUploadDto`（含解析后的 JSON） |
| GET | `/uploads/:id/logs` | 把 Logs 类型上传解析成结构化运行日志快照 → `LogSnapshotDto`（`summary` + `entries[{ index, time, level, source, message, raw }]`） |
| DELETE | `/uploads/:id` | 204 |

## 9. 用户

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/users` | → `UserDto[]`（仅 admin） |
| POST | `/users` | body `{ username, displayName?, password, role }` |
| PATCH | `/users/:id` | body `{ displayName?, role?, isActive?, password? }` |
| DELETE | `/users/:id` | 204（不能删除自己） |

### 成员邀请（仅 admin）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/invitations` | → `InvitationDto[]`（含 `status: active / used / expired`） |
| POST | `/invitations` | body `{ role, note?, expiresInHours? }`（默认 72 小时，1–720）→ `InvitationDto` |
| DELETE | `/invitations/:id` | 撤销未使用的邀请 → `{ success: true }` |

### API Key（仅 admin）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api-keys` | → `ApiKeyDto[]`（只含前缀，不含明文） |
| POST | `/api-keys` | body `{ name, role, expiresInDays? }` → `{ apiKey, record }`（完整明文只返回这一次） |
| POST | `/api-keys/:id/rotate` | 轮换密钥 → `{ apiKey, record }`（旧密钥立即失效） |
| DELETE | `/api-keys/:id` | 停用 → `ApiKeyDto`（记录保留便于追溯） |

## 10. 设置

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/settings` | → `SettingsDto`（含服务端 PGP 公钥信息与集控预设） |
| PATCH | `/settings` | body `{ organizationName?, coreVersion?, allowUnregisteredClients?, httpUrl?, grpcUrl? }` |
| POST | `/settings/server-key/regenerate` | 重新生成 PGP 密钥（会断开所有会话）→ `ServerKeyInfoDto` |
| GET | `/settings/preset` | 查询 `classIdentity` → 集控预设 JSON（供客户端导入） |

## 11. 实时事件（SSE）

`GET /events?token=<accessToken>`，`text/event-stream`。
每条消息为 `ServerEvent`（见 shared 类型），另外每 25 秒一条 `heartbeat`。
前端应据此增量刷新列表与统计，不要整页重取。

## 12. 客户端接口（无需认证，供 ClassIsland 实例调用）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/client/:cuid/manifest` | `ManagementManifest` |
| GET | `/client/:cuid/subjects` | `CiProfile`（仅 `Subjects` 有值） |
| GET | `/client/:cuid/timelayouts` | `CiProfile`（仅 `TimeLayouts` 有值） |
| GET | `/client/:cuid/classplans` | `CiProfile`（仅 `ClassPlans` 有值） |
| GET | `/client/:cuid/policy` | `ManagementPolicy` |
| GET | `/client/:cuid/credentials` | `ManagementCredentialConfig` |
| GET | `/client/:cuid/default-settings` | 应用设置 JSON |
| GET | `/client/:cuid/components` | 组件设置 JSON |

## 13. 集控文件配置（UI 化修改客户端拉取的文件）

管理后台直接配置集控清单模板与每实例的 7 个数据文件；客户端接口（第 12 节）读取的是同一套数据。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/management-files/template` | → 清单模板：`{ serverKind, sources: { [kind]: { enabled, path } } }` |
| PATCH | `/management-files/template` | body `{ serverKind?, sources? }` → 更新模板（全局生效，客户端清单立即变化） |
| GET | `/management-files/instances/:id` | → `{ instance, manifest: { url, content, raw }, files: FileDescriptor[] }` |
| PUT | `/management-files/instances/:id/:kind` | body `{ content }`（任意 JSON）→ 写入该实例的**专属覆盖文件**，同时该数据源版本 +1 并推送 `DataUpdated` |
| DELETE | `/management-files/instances/:id/:kind` | 删除覆盖，回退为档案/分发数据自动生成的内容，版本 +1 |
| GET | `/management-files/instances/:id/:kind/download` | 下载该实例当前生效的文件 JSON |
| POST | `/management-files/instances/:id/push` | 向该实例的在线会话推送 `DataUpdated`（等价于手动「推送更新」） |

`kind` ∈ `classplans` | `timelayouts` | `subjects` | `policy` | `credentials` | `defaultSettings` | `components`。
`FileDescriptor`：`{ kind, label, url, version, source: 'override' | 'resolved' | 'default', content, raw, bytes }`。

- `source = override`：该实例存在覆盖文件，内容原样下发给客户端；
- `source = resolved`：由档案对象（科目/时间表/课表）与分发集合（策略/凭据/默认设置/组件）按 实例 › 分组 › 全局 解析生成；
- `source = default`：没有可用数据，返回内置默认内容。

客户端拉取路径 (`/client/:cuid/:kind`) 既接受驼峰 kind，也接受模板里配置的路径段（如 `default-settings`）。
新实例注册或预登记时会自动把 7 个数据源版本初始化为 1，保证客户端首次接入即可拉取全部配置。

## 14. MCP（面向 AI 的 MCP 服务器）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/mcp` | MCP 协议端点（Streamable HTTP，无状态，仅 POST）。请求头 `Authorization: Bearer <MCP 访问令牌 或 登录 JWT>`（也支持 `X-Api-Key`）。未认证返回 401，非 POST 返回 405 |
| GET | `/settings/mcp` | 仅 admin：`McpInfoDto`（端点 URL、访问令牌、工具名列表、HTTP/stdio 配置片段） |
| POST | `/settings/mcp/regenerate` | 仅 admin：重新生成 MCP 访问令牌（旧令牌立即失效）→ `McpInfoDto` |

工具清单、参数与权限说明见 [docs/MCP.md](MCP.md)。访问令牌保存在 `app_settings` 的 `mcp.apiKey` 中，等效管理员；使用登录 JWT 时按用户角色限制写工具（viewer 只能调用只读工具）。

## 15. 两步验证、成员邀请与 API Key

- **两步验证**：`POST /auth/totp/setup` → 返回 Base32 密钥与 `otpauth://` 链接；`POST /auth/totp/enable` 校验 6 位动态口令后启用并返回 10 枚恢复码（仅显示一次，服务端只存 SHA-256 哈希）；停用需输入密码。登录时先提交用户名密码，返回 `{ twoFactorRequired: true }` 后带 `totpCode` 或 `recoveryCode` 再提交一次；恢复码使用一次即作废。
- **成员邀请**：邀请 token 随机 24 字节、仅可使用一次，可设置 1–720 小时有效期；公开接口 `GET /auth/invitations/:token` 与 `POST /auth/register` 完成自助注册，注册成功即自动登录。
- **API Key**：格式 `ak_` + 48 位十六进制；服务端只保存 SHA-256 哈希与前 10 位前缀；支持角色、过期时间、轮换与停用。请求头 `Authorization: Bearer ak_...`（REST 与 MCP 通用；MCP 也支持 `X-Api-Key`）。创建 / 轮换 / 停用都会写入 `operation_logs`。

## 16. 错误格式

```json
{ "statusCode": 400, "message": "可读的中文错误信息", "error": "Bad Request" }
```
