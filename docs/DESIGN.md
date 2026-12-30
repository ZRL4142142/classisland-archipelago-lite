# 前端设计规范 · Material 3 Expressive × Tailwind CSS

目标：做出「一眼就是 Material 3 Expressive」的管理后台，而不是套一层配色的普通后台。
**不要使用 MUI / Material Web 组件库**，用 Tailwind CSS v4 + 手写组件实现，token 由 `@material/material-color-utilities` 生成。

## 1. 颜色（动态色调）

- 用 `@material/material-color-utilities` 的 `Hct` / `MaterialDynamicColors` / `SchemeTonalSpot`（Expressive 观感可用 `SchemeVibrant` 或 `SchemeExpressive`）从种子色生成 light / dark 两套 scheme。
- 默认种子色建议 `#3D5AFE`（靛蓝）；设置页提供 6–8 个预设种子色 + 自定义取色，实时切换并持久化到 `localStorage`。
- 把结果写成 CSS 变量（`--md-sys-color-primary`、`--md-sys-color-on-primary`、`--md-sys-color-primary-container`、`--md-sys-color-on-primary-container`、`secondary*`、`tertiary*`、`error*`、`surface`、`surface-dim`、`surface-bright`、`surface-container-lowest/low/`、`surface-container-high/highest`、`on-surface`、`on-surface-variant`、`outline`、`outline-variant`、`inverse-surface`、`inverse-on-surface`、`scrim`），并在 Tailwind v4 的 `@theme` 中映射为工具类（如 `bg-surface-container-high`、`text-on-surface-variant`、`border-outline-variant`）。
- 语义状态色：在线 = tertiary/primary 容器；离线 = surface-container-highest；错误 = error 容器；警告用 tertiary。
- **用色调层级表达高度**（surface-container 阶梯），阴影只用于浮层（FAB、菜单、对话框、snackbar）。

## 2. 字体与排版（Expressive 强调对比）

- 字体栈：`"Roboto Variable", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`；数字用 `font-variant-numeric: tabular-nums`。
- 尺度（Expressive 加大加粗）：
  - display-large 57/64 · 700；display-medium 45/52 · 700；display-small 36/44 · 600
  - headline-large 32/40 · 600；headline-medium 28/36 · 600；headline-small 24/32 · 600
  - title-large 22/28 · 600；title-medium 16/24 · 600；title-small 14/20 · 600
  - body-large 16/24 · 400；body-medium 14/20 · 400；body-small 12/16 · 400
  - label-large 14/20 · 600；label-medium 12/16 · 600；label-small 11/16 · 600
- 仪表盘的关键数字用 display 尺度 + 主色；卡片标题用 title；辅助说明用 body-small + on-surface-variant。

## 3. 形状（Expressive 的形状语言）

- 圆角阶梯：`xs 4 / sm 8 / md 12 / lg 16 / xl 24 / xxl 28 / hero 36 / full`。
- 按钮、芯片、分段按钮用 full（胶囊）；卡片 24–28；对话框 28；FAB 16–20；输入框 12（outlined）或 12 12 4 4（filled）。
- **Expressive 点睛**：仪表盘统计卡使用非对称圆角（如 `rounded-tl-[36px] rounded-br-[36px] rounded-tr-[16px] rounded-bl-[16px]`），并让相邻卡片形状互补；空状态插画用几何形状拼贴（圆、胶囊、扇形）。
- 列表项、表格行保持 12–16 圆角并留 4–8px 间距（分离式列表，而非通栏分割线）。

## 4. 运动

- 缓动：emphasized `cubic-bezier(0.2, 0, 0, 1)`；decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)`；accelerate `cubic-bezier(0.3, 0, 0.8, 0.15)`。
- 时长：微交互 150–250ms，容器展开 300–400ms，页面转场 400–500ms；列表入场用 30–40ms 阶梯错峰。
- 卡片悬浮用「容器变换」：轻微放大 + 色调上移，不加粗阴影。
- 尊重 `prefers-reduced-motion`。

## 5. 布局

- 桌面：左侧 Navigation Rail（宽 88px，展开态 240px，可折叠；选中项为 pill 形状的 secondary-container）+ 顶部 App Bar（标题、搜索、主题切换、用户头像）。
- 移动/窄屏：底部 Navigation Bar；内容区单列。
- 内容最大宽度 1440px，页面内边距 24–32px，栅格间距 16–24px。
- 页面结构：页头（标题 + 副标题 + 主要操作 FAB/按钮组）→ 过滤条（chips / 分段按钮 / 搜索）→ 内容。

## 6. 组件清单（自建，放 `src/components/ui`）

Button（filled / tonal / outlined / text / elevated，尺寸 sm/md/lg，带图标与 loading）、IconButton（standard / tonal / outlined）、FAB（small/medium/large/extended）、SplitButton、SegmentedButton、Chip（assist / filter / input / suggestion）、Card（elevated / filled / outlined）、ListItem（1/2/3 行 + 前后置图标与开关）、DataTable（粘性表头、行选择、空状态、加载骨架）、Dialog（确认/表单）、SideSheet（实例详情抽屉）、Tabs（primary / secondary，带指示器动画）、TextField（outlined / filled，带错误态与帮助文本）、Select/Menu、Switch、Checkbox、Radio、Slider、Badge、Avatar、Tooltip、Snackbar（队列）、ProgressIndicator（linear / circular；加载态用 M3 Expressive 的「分段圆弧」风格）、EmptyState、StatCard、StatusDot（在线/离线脉冲）、CodeBlock（JSON 预览）、CopyButton、ConfirmDialog、Skeleton、ErrorBoundary、ThemeSwitcher。

## 7. 页面与路由

`/login`、`/`（仪表盘）、`/instances`、`/instances/:id`（或抽屉）、`/groups`、`/profiles`（Tabs：科目 / 时间表 / 课表 + 导入导出）、`/distribution`（Tabs：策略 / 凭据 / 默认设置 / 组件）、`/commands`、`/audits`、`/uploads`、`/users`、`/settings`（组织与版本、服务端密钥、集控预设、主题）。

## 8. 工程要求

- React 19 + Vite 8 + TypeScript + Tailwind v4（`@tailwindcss/vite`）+ react-router-dom 7 + @tanstack/react-query 5 + lucide-react。
- API 客户端集中在 `src/lib/api.ts`，按 `docs/API.md` 与 `@archipelago/shared` 类型实现；401 自动跳登录；错误统一转 Snackbar。
- SSE：`src/lib/events.ts` 订阅 `/api/v1/events?token=...`，把事件写进 react-query 缓存。
- **不做 Mock 模式**：前端只调用真实后端（`/api/v1`，开发时由 Vite 代理到 50050）。需要演示数据时用后端的 `SEED_DEMO=true`，以及 `apps/server/tools/sim-client.ts` 模拟真实客户端接入。
- 主题：light / dark / system，持久化；种子色可切换。
- 无障碍：所有交互元素可聚焦、`aria-label` 齐备、对比度达标。
- 交付前必须 `npm run build -w @archipelago/web` 通过、`npm run typecheck -w @archipelago/web` 无错误。
