import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { OperationLogsService, type OperationOutcome } from './operation-logs.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const REDACT_KEYS = new Set([
  'password',
  'newpassword',
  'oldpassword',
  'currentpassword',
  'confirmtoken',
  'token',
  'secret',
  'apikey',
  'recoverycode',
  'totpsecret',
  'privatekey',
  'publickey',
  'code',
]);

/** 审计参数脱敏：移除口令 / 令牌类字段，折叠超长字符串（如 Excel base64），限制嵌套深度 */
export function sanitizeAuditPayload(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 3) return '[max-depth]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeAuditPayload(item, depth + 1));
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record)) {
      if (REDACT_KEYS.has(key.toLowerCase())) {
        out[key] = '[redacted]';
        continue;
      }
      const item = record[key];
      if (typeof item === 'string' && item.length > 512) {
        out[key] = `[string ${item.length} chars]`;
        continue;
      }
      out[key] = sanitizeAuditPayload(item, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * 控制面写操作审计拦截器：对所有会产生副作用的 HTTP 请求（POST / PUT / PATCH / DELETE）记录一条 operation_logs。
 * MCP 端点（/api/v1/mcp）由工具层逐个工具审计（含二次确认令牌与参数摘要），此处跳过避免重复。
 */
@Injectable()
export class OperationLogsInterceptor implements NestInterceptor {
  constructor(private readonly logs: OperationLogsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const method = String(req.method ?? '').toUpperCase();
    if (!MUTATING_METHODS.has(method)) return next.handle();

    const routePath = String(req.route?.path ?? req.path ?? '');
    const fullPath = String(req.originalUrl ?? req.url ?? '').split('?')[0];
    // MCP 端点由工具层审计；单端口模式下内部路径同样匹配 /api/v1/mcp
    if (routePath === '/mcp' || req.path === '/api/v1/mcp' || fullPath === '/api/v1/mcp') return next.handle();

    const controllerName = context.getClass().name.replace(/Controller$/, '');
    const handlerName = context.getHandler().name;
    const action = `${controllerName}.${handlerName}`;
    const target = `${method} ${fullPath}`;
    const user = req.user as { username?: string; role?: string } | undefined;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const actor = user?.username || (typeof body.username === 'string' && body.username ? body.username : 'anonymous');
    const baseEntry = {
      actor,
      action,
      target,
      detail: {
        method,
        path: fullPath,
        params: sanitizeAuditPayload(req.body),
        query: sanitizeAuditPayload(req.query),
      },
    };

    return next.handle().pipe(
      tap((result: unknown) => {
        const resultUser = result && typeof result === 'object' ? (result as { user?: { role?: string } }).user : undefined;
        const actorRole = user?.role || resultUser?.role || 'anonymous';
        void this.logs.record({ ...baseEntry, actorRole, outcome: 'ok', message: `HTTP ${res.statusCode}` });
      }),
      catchError((error: unknown) => {
        const status =
          typeof (error as { getStatus?: () => number })?.getStatus === 'function' ? (error as { getStatus: () => number }).getStatus() : 500;
        const outcome: OperationOutcome = status === 401 || status === 403 ? 'denied' : 'failed';
        const message = error instanceof Error ? error.message : String(error);
        void this.logs.record({ ...baseEntry, actorRole: user?.role || 'anonymous', outcome, message: message.slice(0, 300) });
        return throwError(() => error);
      }),
    );
  }
}
