/**
 * MCP 端到端冒烟测试：用官方 SDK 的 Streamable HTTP 客户端连接集控平台的 MCP 服务器，
 * 校验工具列表、读工具、写工具、权限控制、JWT 与 API Key 两种认证，以及 stdio 桥接。
 *
 * 用法：
 *   npx tsx tools/mcp-smoke.ts                      # 使用默认地址与管理员账号
 *   npx tsx tools/mcp-smoke.ts --with-stdio         # 额外验证 stdio 桥接
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import * as path from 'path';

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf('--' + name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const base = arg('http', 'http://127.0.0.1:50050').replace(/\/+$/, '');
const API = base + '/api/v1';
const MCP_URL = base + '/api/v1/mcp';
const ADMIN_USER = arg('user', 'admin');
const ADMIN_PASS = arg('pass', 'admin12345');
const WITH_STDIO = process.argv.includes('--with-stdio');

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}

async function rest(pathname: string, options: { token?: string; method?: string; body?: unknown } = {}): Promise<any> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(API + pathname, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${pathname} → ${response.status}: ${text.slice(0, 200)}`);
  return data;
}

async function connect(token: string): Promise<Client> {
  const client = new Client({ name: 'mcp-smoke', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

async function callJson(client: Client, name: string, args: Record<string, unknown> = {}): Promise<{ text: string; isError: boolean; data: any }> {
  const invoke = async (payload: Record<string, unknown>) => {
    const result: any = await client.callTool({ name, arguments: payload });
    const text = (result.content ?? []).filter((item: any) => item.type === 'text').map((item: any) => item.text).join('\n');
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { text, isError: Boolean(result.isError), data };
  };

  const first = await invoke(args);
  // 写操作需要二次确认：首次调用只返回 confirmToken（未执行），这里自动带上令牌重试一次
  if (first.data?.status === 'confirmation_required' && typeof first.data.confirmToken === 'string') {
    return invoke({ ...args, confirmToken: first.data.confirmToken });
  }
  return first;
}

async function main(): Promise<void> {
  console.log(`MCP URL: ${MCP_URL}`);

  /* 1. 登录并拿到 MCP API Key */
  const login = await rest('/auth/login', { method: 'POST', body: { username: ADMIN_USER, password: ADMIN_PASS } });
  const jwt: string = login.accessToken;
  const mcpInfo = await rest('/settings/mcp', { token: jwt });
  check('GET /settings/mcp 返回端点与令牌', typeof mcpInfo.url === 'string' && mcpInfo.apiKey.startsWith('cimcp_') && mcpInfo.url.endsWith('/api/v1/mcp'), JSON.stringify(mcpInfo).slice(0, 160));
  check('配置片段可解析且含 Authorization', (() => {
    const parsed = JSON.parse(mcpInfo.configSnippets.http);
    const server = parsed.mcpServers['classisland-archipelago'];
    return server.url === mcpInfo.url && server.headers.Authorization === `Bearer ${mcpInfo.apiKey}`;
  })());
  check('暴露 19 个工具', Array.isArray(mcpInfo.tools) && mcpInfo.tools.length === 19, `got ${mcpInfo.tools?.length}`);

  /* 2. 未带令牌时被拒绝 */
  const unauth = await fetch(MCP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'x', version: '1' } } }),
  });
  check('未认证请求返回 401', unauth.status === 401, `status=${unauth.status}`);
  const badKey = await fetch(MCP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer wrong-token' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'x', version: '1' } } }),
  });
  check('错误令牌返回 401', badKey.status === 401, `status=${badKey.status}`);
  const getMethod = await fetch(MCP_URL, { headers: { Authorization: `Bearer ${mcpInfo.apiKey}` } });
  check('GET 返回 405（无状态模式仅支持 POST）', getMethod.status === 405, `status=${getMethod.status}`);

  /* 3. 使用 API Key 连接 */
  const client = await connect(mcpInfo.apiKey);
  const listed = await client.listTools();
  check('listTools 返回 19 个工具', listed.tools.length === 19, `got ${listed.tools.length}`);
  const names = listed.tools.map(tool => tool.name).sort();
  const expected = [...mcpInfo.tools].sort();
  check('工具名与设置页一致', JSON.stringify(names) === JSON.stringify(expected), names.join(','));
  check('每个工具都有 description 与 inputSchema', listed.tools.every(tool => Boolean(tool.description) && typeof tool.inputSchema === 'object'));

  /* 3.1 写操作二次确认 */
  const writeArgs = { target: 'all', type: 'dataUpdated' };
  const firstCall: any = await client.callTool({ name: 'send_command', arguments: writeArgs });
  const firstText = (firstCall.content ?? []).filter((i: any) => i.type === 'text').map((i: any) => i.text).join('\n');
  const firstData = (() => { try { return JSON.parse(firstText); } catch { return null; } })();
  check('写工具未带 confirmToken 不执行且返回令牌', firstCall.isError === true && firstData?.status === 'confirmation_required' && typeof firstData.confirmToken === 'string', firstText.slice(0, 120));
  const tampered: any = await client.callTool({ name: 'send_command', arguments: { ...writeArgs, confirmToken: `${firstData?.confirmToken ?? ''}x` } });
  check('篡改 confirmToken 被拒绝', tampered.isError === true && String(tampered.content?.[0]?.text ?? '').includes('二次确认失败'), String(tampered.content?.[0]?.text ?? '').slice(0, 120));
  const retried: any = await client.callTool({ name: 'send_command', arguments: { ...writeArgs, confirmToken: firstData?.confirmToken } });
  check('带正确 confirmToken 后执行成功', retried.isError !== true && String(retried.content?.[0]?.text ?? '').includes('targetSummary'), String(retried.content?.[0]?.text ?? '').slice(0, 120));

  /* 4. 读工具 */
  const overview = await callJson(client, 'get_console_overview');
  check('get_console_overview 可用', !overview.isError && typeof overview.data?.organizationName === 'string', overview.text.slice(0, 120));

  const instances = await callJson(client, 'list_instances', { pageSize: 50 });
  check('list_instances 返回实例', !instances.isError && Array.isArray(instances.data?.items) && instances.data.items.length > 0, instances.text.slice(0, 120));
  const target = instances.data.items.find((item: any) => item.clientId === '1-101') ?? instances.data.items[0];

  const detail = await callJson(client, 'get_instance', { id: target.id });
  check('get_instance 返回会话与生效对象', !detail.isError && Array.isArray(detail.data?.sessions) && Boolean(detail.data?.effective), detail.text.slice(0, 120));

  const groups = await callJson(client, 'list_groups');
  check('list_groups 可用', !groups.isError && Array.isArray(groups.data));

  const files = await callJson(client, 'get_management_files', { instanceId: target.id });
  check('get_management_files 返回 manifest 与 7 个文件', !files.isError && files.data?.files?.length === 7 && Boolean(files.data?.manifest?.PolicySource), files.text.slice(0, 120));
  const policyBefore = files.data.files.find((file: any) => file.kind === 'policy');
  const versionBefore = policyBefore.version;

  const profiles = await callJson(client, 'list_profiles', { kind: 'subjects' });
  check('list_profiles 返回科目', !profiles.isError && Array.isArray(profiles.data) && profiles.data.length > 0);

  const distribution = await callJson(client, 'list_distribution_sets', { kind: 'policy' });
  check('list_distribution_sets 返回策略集合', !distribution.isError && Array.isArray(distribution.data) && distribution.data.length > 0);

  /* 5. 写工具：覆盖集控文件 → 校验客户端接口 → 还原 */
  const policyContent = {
    DisableProfileClassPlanEditing: true,
    DisableProfileTimeLayoutEditing: false,
    DisableProfileSubjectsEditing: false,
    DisableProfileEditing: true,
    DisableSettingsEditing: true,
    DisableSplashCustomize: false,
    DisableDebugMenu: true,
    AllowExitManagement: false,
    DisableEasterEggs: true,
  };
  const saved = await callJson(client, 'update_management_file', { instanceId: target.id, kind: 'policy', content: policyContent, note: 'mcp smoke' });
  check('update_management_file 保存为实例覆盖且版本 +1', !saved.isError && saved.data?.source === 'override' && saved.data?.version === versionBefore + 1, saved.text.slice(0, 160));

  const manifestAfter = await rest(`/client/${target.cuid}/manifest`);
  const policyAfter = await rest(`/client/${target.cuid}/policy`);
  check('客户端清单 PolicySource 版本同步递增', manifestAfter.PolicySource?.Version === versionBefore + 1, JSON.stringify(manifestAfter.PolicySource));
  check('客户端拿到的策略内容为覆盖后的值', policyAfter.DisableEasterEggs === true && policyAfter.AllowExitManagement === false);

  const included = await callJson(client, 'get_management_files', { instanceId: target.id, includeContent: true });
  const policyFile = included.data.files.find((file: any) => file.kind === 'policy');
  check('get_management_files(includeContent) 返回覆盖内容', policyFile?.content?.DisableDebugMenu === true);

  const pushResult = await callJson(client, 'push_management_files', { instanceId: target.id });
  check('push_management_files 可用', !pushResult.isError && pushResult.data?.pushed === true);

  const reset = await callJson(client, 'reset_management_file', { instanceId: target.id, kind: 'policy' });
  check('reset_management_file 还原为平台生成', !reset.isError && reset.data?.source === 'resolved' && reset.data?.version === versionBefore + 2, reset.text.slice(0, 160));
  const policyReset = await rest(`/client/${target.cuid}/policy`);
  check('还原后客户端内容回到平台数据', policyReset.DisableEasterEggs === false);

  /* 6. 写工具：发送通知与命令（离线目标也应正确返回 offline） */
  const notification = await callJson(client, 'send_notification', {
    target: 'instance',
    ids: [target.id],
    messageMask: 'MCP 冒烟通知',
    messageContent: '由 MCP 工具下发的通知',
    durationSeconds: 6,
    isTopmost: true,
  });
  check('send_notification 返回投递结果', !notification.isError && notification.data?.type === 'notification' && notification.data?.delivered + notification.data?.offline + notification.data?.failed === 1, notification.text.slice(0, 200));
  check('命令创建人为 mcp:api-key', !notification.isError && notification.data?.createdBy === 'mcp:api-key', String(notification.data?.createdBy));

  const command = await callJson(client, 'send_command', { target: 'group', ids: [2], type: 'dataUpdated' });
  check('send_command 返回结果（分组 2）', !command.isError && command.data?.type === 'dataUpdated', command.text.slice(0, 160));

  /* 7. 历史记录 */
  const commands = await callJson(client, 'list_commands', { pageSize: 5 });
  check('list_commands 返回命令历史', !commands.isError && Array.isArray(commands.data?.items) && commands.data.items.length > 0);
  const audits = await callJson(client, 'list_audits', { pageSize: 5 });
  check('list_audits 可用', !audits.isError && Array.isArray(audits.data?.items));
  const uploads = await callJson(client, 'list_uploads', { pageSize: 5 });
  check('list_uploads 可用', !uploads.isError && Array.isArray(uploads.data?.items));
  if (uploads.data?.items?.length > 0) {
    const upload = await callJson(client, 'get_upload', { id: uploads.data.items[0].id });
    check('get_upload 返回完整内容', !upload.isError && (upload.data?.parsed !== undefined || typeof upload.data?.payload === 'string'));
  } else {
    console.log('  - 跳过 get_upload（当前没有上传记录）');
  }

  /* 7.0 运行日志快照工具 */
  const someInstances = await callJson(client, 'list_instances', { pageSize: 1 });
  if (someInstances.data?.items?.length > 0) {
    const logSnap = await callJson(client, 'get_instance_logs', { instanceId: someInstances.data.items[0].id });
    check('get_instance_logs 可调用（找到日志或给出提示）', !logSnap.isError && (logSnap.data?.found === false || typeof logSnap.data?.totalEntries === 'number'), logSnap.text.slice(0, 160));
  } else {
    console.log('  - 跳过 get_instance_logs（当前没有实例）');
  }

  /* 7.1 场景化巡检与操作审计 */
  const inspection = await callJson(client, 'pre_exam_inspection', {});
  check('pre_exam_inspection 返回巡检报告', !inspection.isError && Array.isArray(inspection.data?.suggestions) && typeof inspection.data?.totals?.offlineCount === 'number', inspection.text.slice(0, 160));
  const opLogs = await callJson(client, 'list_operation_logs', { pageSize: 30 });
  check('list_operation_logs 记录写操作（ok）', !opLogs.isError && Array.isArray(opLogs.data?.items) && opLogs.data.items.some((i: any) => i.action === 'mcp.send_command' && i.outcome === 'ok'), opLogs.text.slice(0, 160));
  check('操作审计包含待确认记录（pending）', opLogs.data?.items?.some((i: any) => i.outcome === 'pending') ?? false);
  check('操作审计包含被拒记录（denied）', opLogs.data?.items?.some((i: any) => i.outcome === 'denied') ?? false);

  /* 8. 错误参数应返回可读错误而不是崩溃 */
  const badInstance = await callJson(client, 'get_management_files', { instanceId: 999999 });
  check('不存在的实例返回 isError 且带中文错误', badInstance.isError === true && badInstance.text.includes('实例不存在'), badInstance.text.slice(0, 120));

  await client.close();

  /* 9. JWT 认证 + 只读角色限制 */
  const viewerName = `mcp_viewer_${Date.now().toString(36)}`;
  const viewer = await rest('/users', { token: jwt, method: 'POST', body: { username: viewerName, displayName: 'MCP 只读测试', password: 'viewer12345', role: 'viewer' } });
  try {
    const viewerLogin = await rest('/auth/login', { method: 'POST', body: { username: viewerName, password: 'viewer12345' } });
    const viewerClient = await connect(viewerLogin.accessToken);
    const viewerGroups = await callJson(viewerClient, 'list_groups');
    check('JWT（viewer）可调用只读工具', !viewerGroups.isError && Array.isArray(viewerGroups.data));
    const denied = await callJson(viewerClient, 'send_command', { target: 'all', type: 'dataUpdated' });
    check('JWT（viewer）调用写工具被拒绝', denied.isError === true && denied.text.includes('权限不足'), denied.text.slice(0, 120));
    await viewerClient.close();
  } finally {
    await rest(`/users/${viewer.id}`, { token: jwt, method: 'DELETE' }).catch(() => undefined);
  }

  const jwtClient = await connect(jwt);
  const jwtGroups = await callJson(jwtClient, 'list_groups');
  check('JWT（admin）可调用 MCP 工具', !jwtGroups.isError && Array.isArray(jwtGroups.data));
  await jwtClient.close();

  /* 10. stdio 桥接 */
  if (WITH_STDIO) {
    const stdioClient = new Client({ name: 'mcp-smoke-stdio', version: '1.0.0' });
    const transport = new StdioClientTransport({
      command: 'npx',
      args: ['tsx', path.resolve(__dirname, 'mcp-stdio.ts')],
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env as Record<string, string>, MCP_URL, MCP_TOKEN: mcpInfo.apiKey },
      stderr: 'pipe',
    });
    await stdioClient.connect(transport);
    const stdioTools = await stdioClient.listTools();
    check('stdio 桥接返回同样的 19 个工具', stdioTools.tools.length === 19, `got ${stdioTools.tools.length}`);
    const stdioGroups = await callJson(stdioClient, 'list_groups');
    check('stdio 桥接可调用工具', !stdioGroups.isError && Array.isArray(stdioGroups.data));
    await stdioClient.close();
  }

  console.log(failures === 0 ? '\nMCP_SMOKE_OK' : `\nMCP_SMOKE_FAILED (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(error => {
  console.error('MCP 冒烟测试异常：', error);
  process.exit(1);
});
