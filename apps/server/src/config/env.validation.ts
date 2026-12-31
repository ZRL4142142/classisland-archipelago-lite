import { z } from 'zod';

const isPort = (min: number) => (value: string) => {
  const port = Number(value);
  return Number.isInteger(port) && port >= min && port <= 65535;
};
const portString = z
  .string()
  .regex(/^\d{1,5}$/, '必须是 1-65535 的整数（GATEWAY_PORT 可为 0，表示关闭单端口网关）')
  .refine(isPort(1), '必须是 1-65535 的整数');
const gatewayPortString = z
  .string()
  .regex(/^\d{1,5}$/, '必须是 0-65535 的整数（0 表示关闭网关）')
  .refine(isPort(0), '必须是 0-65535 的整数（0 表示关闭网关）');

const EnvSchema = z
  .object({
    HTTP_PORT: portString.optional(),
    GRPC_PORT: portString.optional(),
    GATEWAY_PORT: gatewayPortString.optional(),
    DB_TYPE: z.enum(['sqlite', 'sqlite3', 'mysql', 'mariadb']).optional(),
    DB_PORT: portString.optional(),
    DB_SYNC: z.enum(['1', '0', 'true', 'false', 'yes', 'no', 'on', 'off']).optional(),
    JWT_EXPIRES_IN: z.string().regex(/^\d+[smhd]?$/, '形如 12h / 30m / 3600').optional(),
    SESSION_IDLE_TIMEOUT_SECONDS: z.string().regex(/^\d+$/, '必须是整数秒').optional(),
  })
  .passthrough();

/**
 * 环境变量校验：在启动、连接数据库之前 fail fast，
 * 避免"服务起来了但连不上库 / 端口写成非数字 / 生产环境沿用默认密码"这类低效排查。
 */
export function validateEnv(raw: Record<string, unknown>): Record<string, unknown> {
  const env: Record<string, unknown> = { ...raw };
  for (const key of ['HTTP_PORT', 'GRPC_PORT', 'GATEWAY_PORT', 'DB_PORT', 'DB_SYNC', 'DB_TYPE', 'JWT_EXPIRES_IN', 'SESSION_IDLE_TIMEOUT_SECONDS']) {
    if (typeof env[key] !== 'string') continue;
    const value = (env[key] as string).trim().toLowerCase();
    // 空字符串等同未设置（.env 里 `KEY=` 这种写法很常见）
    if (value === '') delete env[key];
    else env[key] = value;
  }

  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => `${issue.path.join('.') || '(env)'}: ${issue.message}`).join('；');
    throw new Error(`环境变量校验失败：${detail}`);
  }

  if (String(env.NODE_ENV ?? '').toLowerCase() === 'production') {
    const jwtSecret = String(env.JWT_SECRET ?? '');
    if (jwtSecret.length < 16 || jwtSecret.includes('change-me') || jwtSecret === 'classisland-archipelago-dev-secret') {
      throw new Error('环境变量校验失败：NODE_ENV=production 时必须设置长度 >= 16 且非默认值的 JWT_SECRET');
    }
    if (String(env.ADMIN_PASSWORD ?? '') === 'admin12345' || String(env.ADMIN_PASSWORD ?? '') === '') {
      throw new Error('环境变量校验失败：NODE_ENV=production 时必须设置非默认的管理员密码 ADMIN_PASSWORD');
    }
  }

  return env;
}
