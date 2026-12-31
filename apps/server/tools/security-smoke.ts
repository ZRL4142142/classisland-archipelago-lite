/**
 * 账号安全与成员联动冒烟测试（REST + MCP 认证）：
 *  1) TOTP 两步验证：绑定 → 错误码被拒 → 启用并拿到恢复码 → 登录质询 → 动态口令登录 → 恢复码登录（一次性）→ 停用
 *  2) 成员邀请：创建 → 公开查看邀请信息 → 注册并自动登录 → 邀请失效 → 撤销
 *  3) API Key：创建 → REST/MCP 认证 → 角色受限 → 轮换后旧 Key 失效 → 停用后 401
 *
 * 用法：npx tsx tools/security-smoke.ts [--http http://127.0.0.1:50050] [--user admin] [--pass admin12345]
 */
import { totp } from '../src/common/totp';

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf('--' + name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const base = arg('http', 'http://127.0.0.1:50050').replace(/\/+$/, '');
const API = base + '/api/v1';
const ADMIN_USER = arg('user', 'admin');
const ADMIN_PASS = arg('pass', 'admin12345');
const suffix = Date.now().toString(36);

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}

async function raw(pathname: string, options: { token?: string; method?: string; body?: unknown } = {}): Promise<{ status: number; data: any; text: string }> {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(API + pathname, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { status: response.status, data, text };
}

async function rest(pathname: string, options: { token?: string; method?: string; body?: unknown } = {}): Promise<any> {
  const res = await raw(pathname, options);
  if (res.status < 200 || res.status >= 300) throw new Error(`${options.method ?? 'GET'} ${pathname} → ${res.status}: ${res.text.slice(0, 200)}`);
  return res.data;
}

async function main(): Promise<void> {
  const cleanupUsers: number[] = [];
  const cleanupKeys: number[] = [];
  const cleanupInvites: number[] = [];

  /* 0. 管理员登录 */
  const adminLogin = await rest('/auth/login', { method: 'POST', body: { username: ADMIN_USER, password: ADMIN_PASS } });
  const adminJwt: string = adminLogin.accessToken;
  check('管理员登录成功', typeof adminJwt === 'string' && adminJwt.length > 20);

  /* 1. TOTP 两步验证 */
  const totpUser = `sec_totp_${suffix}`;
  const createdTotpUser = await rest('/users', { token: adminJwt, method: 'POST', body: { username: totpUser, displayName: 'TOTP 冒烟', password: 'totp-pass-123', role: 'viewer' } });
  cleanupUsers.push(createdTotpUser.id);
  const before = await rest('/auth/login', { method: 'POST', body: { username: totpUser, password: 'totp-pass-123' } });
  const totpJwt: string = before.accessToken;
  check('未启用 2FA 时直接登录', typeof totpJwt === 'string' && before.user?.totpEnabled === false);

  const setup = await rest('/auth/totp/setup', { token: totpJwt, method: 'POST' });
  check('totp/setup 返回 secret 与 otpauthUri', typeof setup.secret === 'string' && setup.secret.length >= 16 && String(setup.otpauthUri).startsWith('otpauth://totp/'));

  const wrongEnable = await raw('/auth/totp/enable', { token: totpJwt, method: 'POST', body: { code: 'abcdef' } });
  check('错误验证码启用被拒（400）', wrongEnable.status === 400, `status=${wrongEnable.status}`);

  const enabled = await rest('/auth/totp/enable', { token: totpJwt, method: 'POST', body: { code: totp(setup.secret) } });
  const recoveryCodes: string[] = enabled.recoveryCodes ?? [];
  check('启用 2FA 返回 10 枚恢复码', Array.isArray(recoveryCodes) && recoveryCodes.length === 10 && /^[0-9A-F]{5}-[0-9A-F]{5}$/.test(recoveryCodes[0]));

  const challenge = await rest('/auth/login', { method: 'POST', body: { username: totpUser, password: 'totp-pass-123' } });
  check('登录只带密码时返回两步验证质询', challenge.twoFactorRequired === true && !challenge.accessToken);

  const badTotp = await raw('/auth/login', { method: 'POST', body: { username: totpUser, password: 'totp-pass-123', totpCode: '000000' } });
  check('错误动态口令登录被拒（401）', badTotp.status === 401, `status=${badTotp.status}`);

  const goodTotp = await rest('/auth/login', { method: 'POST', body: { username: totpUser, password: 'totp-pass-123', totpCode: totp(setup.secret) } });
  check('正确动态口令登录成功', typeof goodTotp.accessToken === 'string' && goodTotp.user?.totpEnabled === true);

  const viaRecovery = await rest('/auth/login', { method: 'POST', body: { username: totpUser, password: 'totp-pass-123', recoveryCode: recoveryCodes[0] } });
  check('恢复码登录成功', typeof viaRecovery.accessToken === 'string');
  const reuseRecovery = await raw('/auth/login', { method: 'POST', body: { username: totpUser, password: 'totp-pass-123', recoveryCode: recoveryCodes[0] } });
  check('恢复码不可重复使用（401）', reuseRecovery.status === 401, `status=${reuseRecovery.status}`);

  const disableWrong = await raw('/auth/totp/disable', { token: viaRecovery.accessToken, method: 'POST', body: { password: 'not-the-password' } });
  check('错误密码停用 2FA 被拒', disableWrong.status === 400 || disableWrong.status === 401, `status=${disableWrong.status}`);
  const disableRight = await raw('/auth/totp/disable', { token: viaRecovery.accessToken, method: 'POST', body: { password: 'totp-pass-123' } });
  check('正确密码停用 2FA（204）', disableRight.status === 204, `status=${disableRight.status}`);
  const afterDisable = await rest('/auth/login', { method: 'POST', body: { username: totpUser, password: 'totp-pass-123' } });
  check('停用后只需密码即可登录', typeof afterDisable.accessToken === 'string' && afterDisable.user?.totpEnabled === false);

  /* 2. 成员邀请 */
  const invite = await rest('/invitations', { token: adminJwt, method: 'POST', body: { role: 'teacher', note: '冒烟邀请', expiresInHours: 1 } });
  cleanupInvites.push(invite.id);
  check('创建邀请链接（角色 teacher）', typeof invite.token === 'string' && invite.token.length >= 32 && invite.role === 'teacher' && invite.status === 'active');

  const info = await rest(`/auth/invitations/${invite.token}`);
  check('公开邀请信息有效且带角色', info.valid === true && info.role === 'teacher' && typeof info.organizationName === 'string');

  const inviteUser = `sec_invite_${suffix}`;
  const registered = await rest('/auth/register', { method: 'POST', body: { token: invite.token, username: inviteUser, displayName: '受邀老师', password: 'invite-pass-123' } });
  check('通过邀请链接注册并自动登录（角色 teacher）', typeof registered.accessToken === 'string' && registered.user?.username === inviteUser && registered.user?.role === 'teacher');
  if (registered.user?.id) cleanupUsers.push(registered.user.id);

  const replay = await raw('/auth/register', { method: 'POST', body: { token: invite.token, username: `${inviteUser}_2`, password: 'invite-pass-123' } });
  check('同一邀请链接不能二次注册（400）', replay.status === 400, `status=${replay.status}`);
  const infoAfter = await rest(`/auth/invitations/${invite.token}`);
  check('已使用的邀请信息变为无效', infoAfter.valid === false);

  const invite2 = await rest('/invitations', { token: adminJwt, method: 'POST', body: { role: 'viewer' } });
  await rest(`/invitations/${invite2.id}`, { token: adminJwt, method: 'DELETE' });
  const infoRevoked = await rest(`/auth/invitations/${invite2.token}`);
  check('撤销后的邀请链接无效', infoRevoked.valid === false);

  const invitations = await rest('/invitations', { token: adminJwt });
  check('邀请列表含已使用记录', Array.isArray(invitations) && invitations.some((item: any) => item.id === invite.id && item.status === 'used' && item.usedByUsername === inviteUser));

  /* 3. API Key */
  const createdKey = await rest('/api-keys', { token: adminJwt, method: 'POST', body: { name: '冒烟只读 Key', role: 'viewer', expiresInDays: 7 } });
  const keyId: number = createdKey.record?.id;
  cleanupKeys.push(keyId);
  const apiKey: string = createdKey.apiKey;
  check('创建 API Key 返回 ak_ 明文且只回传前缀', typeof apiKey === 'string' && /^ak_[0-9a-f]{48}$/.test(apiKey) && createdKey.record?.keyPrefix === apiKey.slice(0, 10), `prefix=${createdKey.record?.keyPrefix}`);

  const listWithJwt = await rest('/api-keys', { token: adminJwt });
  check('API Key 列表不泄露明文', Array.isArray(listWithJwt) && listWithJwt.every((item: any) => item.apiKey === undefined && typeof item.keyPrefix === 'string'));

  const instancesWithKey = await raw('/instances', { token: apiKey });
  check('API Key 可调用 REST（viewer 只读）', instancesWithKey.status === 200 && Array.isArray(instancesWithKey.data?.items));
  const usersWithKey = await raw('/users', { token: apiKey });
  check('viewer 角色的 API Key 访问 /users 被拒（403）', usersWithKey.status === 403, `status=${usersWithKey.status}`);

  const mcpInit = await fetch(base + '/api/v1/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'security-smoke', version: '1.0.0' } } }),
  });
  check('API Key 可认证 MCP 端点（200）', mcpInit.status === 200, `status=${mcpInit.status}`);
  const mcpBadKey = await fetch(base + '/api/v1/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ak_000000000000000000000000000000000000000000000000' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'x', version: '1' } } }),
  });
  check('伪造的 API Key 调 MCP 返回 401', mcpBadKey.status === 401, `status=${mcpBadKey.status}`);

  const rotated = await rest(`/api-keys/${keyId}/rotate`, { token: adminJwt, method: 'POST' });
  const newKey: string = rotated.apiKey;
  check('轮换后得到新 Key 且前缀变化', typeof newKey === 'string' && newKey !== apiKey && rotated.record?.keyPrefix === newKey.slice(0, 10));
  const oldKeyUse = await raw('/instances', { token: apiKey });
  check('轮换后旧 Key 立即失效（401）', oldKeyUse.status === 401, `status=${oldKeyUse.status}`);
  const newKeyUse = await raw('/instances', { token: newKey });
  check('新 Key 可继续调用 REST', newKeyUse.status === 200, `status=${newKeyUse.status}`);

  const revoked = await rest(`/api-keys/${keyId}`, { token: adminJwt, method: 'DELETE' });
  check('停用 API Key 后状态为不可用', revoked.isActive === false);
  const afterRevoke = await raw('/instances', { token: newKey });
  check('停用后 Key 调用 REST 返回 401', afterRevoke.status === 401, `status=${afterRevoke.status}`);

  /* 4. 运行日志快照接口错误处理 */
  const missingLogs = await raw('/uploads/999999/logs', { token: adminJwt });
  check('不存在的上传记录查询日志返回 404', missingLogs.status === 404, `status=${missingLogs.status}`);

  /* 清理 */
  for (const key of cleanupKeys) await raw(`/api-keys/${key}`, { token: adminJwt, method: 'DELETE' }).catch(() => undefined);
  for (const id of cleanupInvites) await raw(`/invitations/${id}`, { token: adminJwt, method: 'DELETE' }).catch(() => undefined);
  for (const id of cleanupUsers) await raw(`/users/${id}`, { token: adminJwt, method: 'DELETE' }).catch(() => undefined);

  console.log(failures === 0 ? '\nSECURITY_SMOKE_OK' : `\nSECURITY_SMOKE_FAILED (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('冒烟测试异常：', error);
  process.exit(1);
});
