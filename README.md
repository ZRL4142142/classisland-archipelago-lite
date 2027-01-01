<p align="center"><img src="docs/icon.jpg" width="96" height="96" alt="Archipelago 图标" /></p>

# Archipelago Lite · 群岛集控轻量版

> 全套 ClassIsland 集控，塞进 **一个进程、一个端口、一个 SQLite 文件**。

[![CI](https://github.com/ZRL4142142/classisland-archipelago-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/ZRL4142142/classisland-archipelago-lite/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-%E2%89%A522.5-3c873a?logo=node.js)](https://nodejs.org)
[![SQLite](https://img.shields.io/badge/DB-SQLite%20%E9%9B%B6%E4%BE%9D%E8%B5%96-003b57?logo=sqlite)](https://sqlite.org)

**Archipelago Lite** 是 [Archipelago 群岛集控](https://github.com/ZRL4142142/classisland-archipelago) 的轻量版：专为**单校、年级组、实验室、网络隔离环境**准备的"盒子"——装上就能用，不用装 MySQL、不用开两个端口、不用配反向代理。

## 雨云云应用一键部署

[![通过雨云一键部署](https://rainyun-apps.cn-nb1.rains3.com/materials/deploy-on-rainyun-cn.svg)](https://app.rainyun.com/apps/rca/store/8264?ref=577750)

> 点击上方按钮即可在雨云云应用一键部署；推广参数 UID `577750` 已带上。

也可以在 [雨云云应用](https://app.rainyun.com/apps/rca/project) 项目里手动部署：

- 镜像：`ghcr.io/zrl4142142/classisland-archipelago-lite:latest`
- 服务端口：`21196`（TCP，外部访问；Web 与 gRPC 共用这一个端口）
- 持久化卷：挂载到 `/app/data`（SQLite 数据库就在其中）
- 环境变量：`NODE_ENV=production`、`JWT_SECRET`（≥16 位且非默认值）、`ADMIN_PASSWORD`（非 `admin12345`）
- 首次启动约 10 秒后可用，用安装时填写的管理员账号登录

## 界面预览

| 仪表盘 | 实例管理 | 命令下发 |
| --- | --- | --- |
| ![仪表盘](screenshots/02-dashboard.png) | ![实例管理](screenshots/03-instances.png) | ![命令下发](screenshots/08-commands.png) |

<details>
<summary>更多截图（登录 / 分组 / 档案 / 分发配置 / 集控文件 / 审计 / 上传 / 用户 / 设置）</summary>

| | |
| --- | --- |
| ![登录](screenshots/01-login.png) | ![分组](screenshots/04-groups.png) |
| ![档案](screenshots/05-profiles.png) | ![分发配置](screenshots/06-distribution.png) |
| ![集控文件](screenshots/07-management-files.png) | ![审计](screenshots/09-audits.png) |
| ![上传](screenshots/10-uploads.png) | ![用户](screenshots/11-users.png) |
| ![设置](screenshots/12-settings.png) | |

</details>

## 3 分钟上手

### Docker（一条命令）

```bash
docker compose up -d --build
# 打开 http://localhost:21196 ，默认账号 admin / admin12345
```

数据存在 `./data/archipelago.db`（compose 已挂载到容器的 `/app/data`），重新部署不丢配置。

### 原生 Node

> 前置：Node.js ≥ 22.5（内置 SQLite 构建需要）、npm ≥ 10。**不需要 MySQL / Redis / Python。**

```bash
npm install
npm run build
npm start
# 打开 http://localhost:21196
```

首次启动会自动创建 SQLite 数据库（`apps/server/data/archipelago.db`）、管理员账号与服务端 PGP 密钥。

## 运行形态

| 项 | Archipelago Lite（本仓库） | Archipelago 主仓 |
| --- | --- | --- |
| 定位 | 单租户"盒子" | 功能齐全的集控平台（可多租户） |
| 数据库 | **默认 SQLite**，零外部依赖（可切 MySQL） | MySQL 8 |
| 端口 | **单端口 `21196`**：HTTP/1.1（Web）与 h2c（gRPC）同端口 | HTTP `50050` + gRPC `50051` |
| 功能 | 与主仓一致（含 MCP、集控文件、模拟器） | 与主仓一致 |
| 部署 | `docker compose up` / `npm start` | 需 MySQL 与反向代理 |

> 代码同源：Lite = 主仓 + 轻量默认值（SQLite 默认、单端口网关默认 21196、Docker 打包）。两仓的 `apps/server/src` 逻辑一致，便于互相回移修复。

## 单端口是怎么做到的

`apps/server/src/modules/gateway/gateway.service.ts`：

- 对外只监听一个 TCP 端口（默认 `21196`，`GATEWAY_PORT=0` 可关闭），内部 HTTP / gRPC 只监听回环；
- **按连接首部嗅探协议**：读到 HTTP/2 客户端前置帧（`PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n`）就转发到 gRPC 端口，其余（HTTP/1.1）转发到 Web 端口；
- L4 隧道原样转发字节流，不解析 HTTP/2 帧——trailers、双向流、keepalive 全部透明；
- 可选 TLS：设 `GATEWAY_TLS_CERT` / `GATEWAY_TLS_KEY` 后按 ALPN 协商结果分流（`h2` → gRPC，`http/1.1` → Web）。

**已知取舍**：走网关时内部服务看到的对端是网关回环地址，单端口模式下实例的 `remoteAddress` 会记录为 `127.0.0.1`。需要真实客户端 IP 时，设 `GATEWAY_PORT=0` 回到双端口（`HTTP_PORT`/`GRPC_PORT`）。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `GATEWAY_PORT` | `21196` | 对外单端口（Web + gRPC）；`0` 关闭网关，退回双端口 |
| `GATEWAY_BIND` | `0.0.0.0` | 网关监听地址 |
| `INTERNAL_BIND` | 网关开启时 `127.0.0.1` | 内部 HTTP/gRPC 监听地址 |
| `HTTP_PORT` / `GRPC_PORT` | `50050` / `50051` | 网关关闭时的内部端口 |
| `PUBLIC_HTTP_URL` / `PUBLIC_GRPC_URL` | 自动指向网关端口 | 生成客户端接入预设用的对外地址 |
| `DB_TYPE` | `sqlite` | `sqlite`（默认）或 `mysql` |
| `SQLITE_PATH` | `data/archipelago.db` | SQLite 文件路径 |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | — | 仅 `DB_TYPE=mysql` 时使用 |
| `JWT_SECRET` | 开发默认值 | **生产环境（`NODE_ENV=production`）必须改为 ≥16 位随机串**，否则拒绝启动 |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / `admin12345` | 首次启动创建的管理员；生产环境拒绝默认密码 |
| `SEED_DEMO` | `false` | 写入演示数据（实例、档案、分发、命令等） |

完整示例见 [`apps/server/.env.example`](apps/server/.env.example)。

## 可信基建与 AI 原生（与主仓一致）

- **CI**：`.github/workflows/ci.yml` —— `npm ci` → 构建 shared → `typecheck` → `build` → `npm test` → Excel 导入冒烟（`npx tsx tools/excel-smoke.ts`）
- **单元测试**：`npm test`（Vitest，31 项）覆盖二次确认令牌、环境变量校验、TOTP（RFC 6238 向量）、日志快照解析、API Key 工具、gRPC 鉴权工具（MAC / 协议 metadata）与操作审计脱敏
- **写操作二次确认**：MCP 的 5 个写工具必须带 `confirmToken`（HMAC 绑定工具 + 身份 + 参数 + 3 分钟）再调用才执行
- **全量操作审计**：每次写操作（待确认 / 被拒 / 成功 / 失败）写入 `operation_logs` —— REST 的实例、分组、档案（含 Excel 导入）、分发、集控文件、命令、上传、用户、设置、API Key、邀请等写操作由全局拦截器统一记录（口令与令牌字段自动脱敏），MCP 写工具按工具记录；可用 `list_operation_logs` 或 `GET /api/v1/operation-logs` 查询
- **gRPC 鉴权加固**：所有调用强制校验 `protocol_name` / `protocol_version`；握手严格校验已登记 MAC（空 MAC 不再放行）；`UnRegister` / `UploadConfig` / `LogEvent` / `ListenCommand` 必须携带与 `cuid` 匹配的有效会话，`UnRegister` 还复核 MAC
- **考前巡检**：MCP 工具 `pre_exam_inspection` 一次给出离线/失联终端、近 24h 命令失败、崩溃审计与处置建议
- **内置 MCP 服务器**（19 工具，Streamable HTTP + stdio 桥接）：`POST http://<host>:21196/api/v1/mcp`，详见 [docs/MCP.md](docs/MCP.md)
- **客户端模拟器**：`cd apps/server && npx tsx tools/sim-client.ts --client-id sim-101 --duration 60`（默认连 `127.0.0.1:21196`）
- **运行日志快照**：实例详情一键「拉取运行日志」（`GetClientConfig` → `Logs`），客户端回传后在「客户端上传」里解析成结构化条目（时间 / 级别 / 来源 / 消息），支持级别过滤与关键字搜索；MCP `get_instance_logs` 可直接读取，接口 `GET /api/v1/uploads/:id/logs`
- **账号安全与成员协作**：TOTP 两步验证（含 10 枚一次性恢复码）、成员邀请链接（带角色与有效期自助注册）、按角色发放的 API Key（`ak_` 前缀、只存 SHA-256 哈希、可轮换 / 停用 / 过期，REST 与 MCP 通用）

## 档案对象与 Excel 导入

档案对象（科目 / 时间表 / 课表）除了界面编辑与 ClassIsland 档案 JSON 导入导出外，还支持用一张 **Excel（`.xlsx`）工作簿**批量导入：

- 工作簿包含三张可识别的表：`科目`、`时间表`、`课表`（可只填其中几张），表头位于第 1 行；
- 界面「档案对象 → 导入 → Excel 表格」可**下载模板 → 选择文件 → 解析并预览 → 确认导入**，预览会给出各表的新增 / 更新 / 跳过数量与逐行问题；
- 接口：`GET /api/v1/profiles/excel-template`（模板）与 `POST /api/v1/profiles/import-excel`（`dryRun: true` 仅预览），同范围同名对象会更新而不是重复新建；
- 完整列定义、别名、校验规则与示例见 [docs/EXCEL.md](docs/EXCEL.md)；
- 自测：`cd apps/server && npx tsx tools/excel-smoke.ts`（不依赖数据库）。

## 运行日志 / 两步验证 / 成员邀请 / API Key（与主仓一致）

- **运行日志快照**：实例详情「拉取运行日志」下发 `GetClientConfig`（`configType = Logs`）；客户端回传后可在「客户端上传」查看结构化条目，或用 `GET /api/v1/uploads/:id/logs`、MCP `get_instance_logs` 读取；
- **TOTP 两步验证**：设置页「账号安全」绑定验证器（RFC 6238，6 位 / 30 秒），启用后返回 10 枚一次性恢复码；登录时先返回 `{ twoFactorRequired: true }` 质询，再提交 `totpCode` 或 `recoveryCode`；
- **成员邀请**：管理员在「成员管理」生成带角色与有效期（1–720 小时）的邀请链接，受邀人打开 `/register` 自助注册并自动登录，链接使用一次即失效；
- **API Key**：设置页「API Key」创建 `ak_` 前缀密钥（只存 SHA-256 哈希、可设角色与过期），同时适用于 REST 与 MCP；轮换后旧 Key 立即失效，停用后返回 401；
- **自测**：`cd apps/server && npx tsx tools/security-smoke.ts`（账号安全与成员联动）、`npx tsx tools/mcp-smoke.ts --with-stdio`（19 工具）。

## 数据与备份

```bash
# 停服后冷备份（最简单）
cp data/archipelago.db backup-$(date +%F).db
# 或在线热备份（SQLite 在线备份 API）
sqlite3 data/archipelago.db ".backup 'backup.db'"
```

## 目录结构

```
apps/server/        NestJS 服务（SQLite 默认 + 单端口网关）
  src/modules/gateway/   单端口协议嗅探网关
apps/web/           React + Vite 前端（构建产物由后端托管）
packages/shared/    协议常量与共享类型
Dockerfile         docker compose 用镜像
```

## 文档

- [docs/MCP.md](docs/MCP.md)：MCP 接入、19 个工具、三种令牌（MCP 令牌 / API Key / JWT）、二次确认与操作审计
- [docs/API.md](docs/API.md)：REST 契约
- [docs/EXCEL.md](docs/EXCEL.md)：Excel 表格导入规范（科目 / 时间表 / 课表）
- [docs/DESIGN.md](docs/DESIGN.md)：Material 3 Expressive 设计规范

## 声明

本项目（Archipelago Lite · 群岛集控轻量版）是独立开发的第三方开源项目，**与 ClassIsland 及其维护组（ClassIsland 组织与项目维护者）没有任何隶属、合作、赞助或官方关联**。

- ClassIsland 是其对应权利人的项目与名称；本项目只是兼容 ClassIsland 客户端所用 Cyrene MSP 协议（`2.0.0.0`）的集控服务端实现，协议定义取自官方公开仓库，用于互操作与学习。
- 本项目的功能、发布与言论均由本项目作者负责，不代表 ClassIsland 官方立场；问题反馈请提交到本项目仓库，而非 ClassIsland 官方渠道。
- 本项目以 MIT 许可开源，与 ClassIsland 的许可无关；使用、部署与分发请自行评估合规性。

## 许可证

[MIT License](LICENSE)，Copyright © 2026 ZRL4142142。
