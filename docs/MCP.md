# MCP 服务器（面向 AI 的控制台接入）

集控平台内置一个 **Model Context Protocol (MCP) 服务器**，让 AI 客户端（MCode、Claude Desktop、Cursor 等）可以直接查询终端状态、下发通知与命令、读写每台实例的集控文件、查看审计与上传记录，以及读取客户端回传的运行日志快照。

实现基于官方 [`@modelcontextprotocol/sdk`](https://www.npmjs.com/package/@modelcontextprotocol/sdk) 1.x，不依赖任何第三方网关。

## 端点与传输

| 项 | 值 |
| --- | --- |
| 端点 | `POST {PUBLIC_HTTP_URL}/api/v1/mcp`（默认 `http://localhost:21196/api/v1/mcp`） |
| 传输 | Streamable HTTP（无状态模式，每次请求独立建连，不需要会话 ID；只接受 POST，GET/DELETE 返回 405） |
| 响应 | `enableJsonResponse: true`，即 JSON 响应（不升级 SSE） |
| 认证 | `Authorization: Bearer <MCP 访问令牌>`（也支持 `X-Api-Key`），或登录 JWT |

### 三种令牌

- **MCP 访问令牌**（`cimcp_` 开头）：在「设置 → MCP 接入」中查看、复制与重新生成，保存在服务端 `app_settings`（键 `mcp.apiKey`）。它等效于管理员，适合长期配置在 AI 客户端里。
- **API Key**（`ak_` 开头）：在「设置 → API Key」中创建、轮换与停用；服务端只保存 SHA-256 哈希，可按角色（`admin` / `teacher` / `viewer`）授权并设置过期时间。同一把 Key 既能调 REST API，也能调 MCP 端点；停用或过期后立即 401。
- **登录 JWT**：`POST /api/v1/auth/login` 得到的 `accessToken`。按用户角色授权：`admin` / `teacher` 可调用全部工具，`viewer` 只能调用只读工具（写工具返回「权限不足」错误）。

> 无令牌或令牌错误返回 HTTP 401；令牌在请求头中传递，不会出现在 URL 里。

## 客户端配置

设置页会按当前地址与令牌生成可直接粘贴的 JSON。

Streamable HTTP 客户端（推荐）：

```json
{
  "mcpServers": {
    "classisland-archipelago": {
      "type": "http",
      "url": "http://localhost:21196/api/v1/mcp",
      "headers": { "Authorization": "Bearer cimcp_xxxxxxxx" }
    }
  }
}
```

只支持 stdio 的客户端（通过仓库内的桥接脚本转发，需要本机有 Node 且能访问到服务端）：

```json
{
  "mcpServers": {
    "classisland-archipelago": {
      "command": "npx",
      "args": ["tsx", "apps/server/tools/mcp-stdio.ts"],
      "env": { "MCP_URL": "http://localhost:21196/api/v1/mcp", "MCP_TOKEN": "cimcp_xxxxxxxx" }
    }
  }
}
```

也可以用命令行直接桥接：

```bash
MCP_URL=http://localhost:21196/api/v1/mcp MCP_TOKEN=cimcp_xxx npx tsx apps/server/tools/mcp-stdio.ts
```

## 工具清单（19 个）

### 只读工具

| 工具 | 参数 | 说明 |
| --- | --- | --- |
| `get_console_overview` | — | 在线/离线统计、近 24 小时命令/审计/上传数量、组织名称、核心版本、HTTP/gRPC 地址、公钥指纹 |
| `list_instances` | `search?` `groupId?` `status?` `page?` `pageSize?` | 列出实例（在线状态、最近在线、MAC、各数据源版本） |
| `get_instance` | `id` | 实例详情：会话、生效对象、版本号 |
| `list_groups` | — | 分组列表与实例数量 |
| `get_management_files` | `instanceId` `includeContent?` | 集控清单 manifest + 7 个数据文件的元信息（来源/版本/大小/URL）；`includeContent=true` 返回完整 JSON |
| `list_profiles` | `kind` `scopeType?` `scopeId?` `search?` | 查询科目 / 时间表 / 课表 |
| `list_distribution_sets` | `kind` | 查询限制策略 / 凭据 / 默认设置 / 组件设置集合 |
| `list_commands` | `page?` `pageSize?` | 命令下发历史与逐实例投递结果 |
| `list_audits` | `instanceId?` `event?` `page?` `pageSize?` | 客户端审计事件 |
| `list_uploads` | `instanceId?` `configType?` `page?` `pageSize?` | 客户端 ConfigUpload 记录（元信息） |
| `get_upload` | `id` | 单条上传的完整解析内容 |
| `get_instance_logs` | `instanceId` `uploadId?` `level?` `offset?` `limit?` | **运行日志快照**：把客户端回传的 Logs 解析成结构化条目（时间 / 级别 / 来源 / 消息），默认取该实例最新一份，可按级别过滤与分页（纯只读） |
| `pre_exam_inspection` | `staleHours?` `commandLookback?` | **考前巡检**：离线/失联终端、近 24h 命令失败明细、崩溃审计与处置建议（纯只读） |
| `list_operation_logs` | `action?` `actor?` `outcome?` `page?` `pageSize?` | 控制面操作审计（谁发起了哪些写操作、待确认/被拒/成功/失败） |

### 写入工具（需要 admin / teacher）

| 工具 | 参数 | 说明 |
| --- | --- | --- |
| `send_notification` | `target` `ids?` `messageContent` `messageMask?` `durationSeconds?` `repeatCounts?` `isEmergency?` `isTopmost?` `isSpeechEnabled?` `isSoundEnabled?` `isEffectEnabled?` `note?` | 向实例/分组/全部实例下发通知，返回逐实例投递结果 |
| `send_command` | `target` `ids?` `type`（`restart` / `dataUpdated` / `getClientConfig`）`configType?` `note?` | 下发控制命令 |
| `update_management_file` | `instanceId` `kind` `content` `note?` | **覆盖实例的集控文件**（写入 `instance_file_overrides`），该数据源版本 +1 并推送 `DataUpdated` |
| `reset_management_file` | `instanceId` `kind` | 删除覆盖，回退为平台根据档案/分发数据生成的内容 |
| `push_management_files` | `instanceId` | 通知在线客户端重新拉取集控数据（等价于页面上的「推送更新」） |

`kind` 取值与页面一致：`classplans` 课表、`timelayouts` 时间表、`subjects` 科目、`policy` 限制策略、`credentials` 凭据、`defaultSettings` 默认设置、`components` 组件设置。

`target` 为 `instance` 时 `ids` 是实例 ID 列表，为 `group` 时是分组 ID 列表，为 `all` 时忽略。

`update_management_file` 的 `content` 必须是该数据源对应格式的 JSON（对象，或可直接解析的 JSON 字符串）：

- `policy` → `ManagementPolicy`（9 个布尔开关，缺省字段自动补默认值）
- `credentials` → `ManagementCredentialConfig`（`UserCredential` / `AdminCredential` 与 7 个 `*AuthorizeLevel`）
- `subjects` / `timelayouts` / `classplans` → `CiProfile`（`{ Name, Subjects|TimeLayouts|ClassPlans: { "<GUID>": 对象 } }`）
- `defaultSettings` → ClassIsland 应用设置 JSON；`components` → 组件配置 JSON

调用效果与管理界面「集控文件」页面完全一致：保存后客户端清单里对应数据源的 `Version` 递增，在线客户端立刻收到 `DataUpdated` 并重新拉取。

## 写操作二次确认与操作审计

MCP 的 5 个写工具（`send_notification` / `send_command` / `update_management_file` / `reset_management_file` / `push_management_files`）调用分两步：

1. **第一次调用（不带 `confirmToken`）**：不执行任何操作，返回 `isError: true` 与一段 JSON：

```json
{
  "status": "confirmation_required",
  "tool": "send_command",
  "message": "写操作尚未执行：确认参数无误后，带上 confirmToken 再调用一次（参数必须一致，令牌 3 分钟内有效）。",
  "confirmToken": "eyJ2IjoxLCJ0b29sIjoi...signature",
  "expiresAt": "2026-12-30T04:10:00.000Z"
}
```

2. **第二次调用**：把同一个 `confirmToken` 作为参数带上，参数与原调用**完全一致**才会执行。

```json
{ "target": "group", "ids": [2], "type": "dataUpdated", "confirmToken": "eyJ2IjoxLCJ0b29sIjoi...signature" }
```

约束：

- 令牌是 `HMAC-SHA256(JWT_SECRET, {tool, actor, argsDigest, exp})`，**绑定工具名 + 调用身份 + 参数摘要 + 3 分钟有效期**；换参数、换身份、换工具、过期、篡改签名都会返回「二次确认失败：…」。
- 已有的冒烟脚本（`tools/mcp-smoke.ts`）会自动完成这两步，无需手工处理。
- 身份是 viewer 时直接返回「权限不足」，不签发令牌。

**操作审计**：每一次写操作（包括 `pending` 待确认、`denied` 被拒、`ok` 成功、`failed` 失败）都会写入 `operation_logs` 表（发起者、角色、动作、参数摘要、结果、时间）。查询方式：

- MCP 工具 `list_operation_logs`（可按 `action` / `actor` / `outcome` 过滤）
- `GET /api/v1/operation-logs`（仅 admin）

> 二次确认与审计是「防手滑 + 可追溯」的护栏，不是人类审批。要让人类把关，请为本服务器配置 viewer 账号给只读 AI，或用人机协同的流程（AI 发起 → 人看审计 → 人带令牌执行）。

## 返回格式与错误

- 成功：`content: [{ type: 'text', text: <格式化后的 JSON> }]`，并带有工具的只读注解（`readOnlyHint`）。
- 失败：`isError: true` + 中文可读错误（例如 `调用失败：实例不存在`、`权限不足：...`）。
- 命令类工具返回 `delivered / offline / failed` 与逐实例 `results`，离线目标会标记为 `offline` 而不是失败。

## 自测

```bash
cd apps/server
npx tsx tools/mcp-smoke.ts                # API Key + JWT + 权限 + 读写工具
npx tsx tools/mcp-smoke.ts --with-stdio   # 额外验证 stdio 桥接
```

冒烟脚本覆盖：未认证/错误令牌返回 401、GET 返回 405、`listTools` 数量与设置页一致、每个工具都有 description 与 inputSchema、覆盖集控文件后客户端清单版本同步递增且内容生效、还原后回到平台数据、通知与命令的投递结果、viewer 角色调用写工具被拒绝、stdio 桥接可列出并调用工具。

## 实现位置

| 文件 | 职责 |
| --- | --- |
| `apps/server/src/modules/mcp/mcp.module.ts` | 模块装配 |
| `apps/server/src/modules/mcp/mcp.controller.ts` | `POST /api/v1/mcp`：认证 + 每次请求创建 `McpServer` 与 `StreamableHTTPServerTransport` |
| `apps/server/src/modules/mcp/mcp-tools.service.ts` | 19 个工具定义、参数校验（zod）、角色限制与错误包装 |
| `apps/server/src/modules/mcp/mcp-auth.service.ts` | MCP 访问令牌 / API Key（`ak_`）/ JWT 解析 |
| `apps/server/src/modules/mcp/mcp-settings.controller.ts` | `GET /settings/mcp`、`POST /settings/mcp/regenerate`（仅管理员） |
| `apps/server/tools/mcp-stdio.ts` | stdio ↔ Streamable HTTP 桥接 |
| `apps/server/tools/mcp-smoke.ts` | 端到端冒烟测试 |
| `apps/web/src/pages/SettingsPage.tsx` | 设置页「MCP 接入」卡片（端点、令牌、工具、配置片段、重新生成） |

## 已知边界

- 无状态模式：不维护 MCP 会话，不支持服务端推送的 resource/prompt 订阅；工具是唯一的交互方式（暂未暴露 resources 与 prompts）。
- 写工具目前只覆盖命令与集控文件；档案/分发集合的增删改仍在管理界面或 REST 接口中完成（MCP 暴露了它们的查询工具）。
- 工具调用会写服务端日志（`[McpToolsService] MCP 工具 xxx 调用成功（mcp:api-key）`），但不会写入「审计事件」表（审计表记录的是客户端上报的事件）。
