import { Injectable } from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { AppConfigService } from '../../config/app-config.service';

/** 稳定序列化：对象键排序，保证同一份参数得到同一个摘要 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map((v) => stableStringify(v)).join(',') + ']';
  const obj = value as Record<string, unknown>;
  return (
    '{' +
    Object.keys(obj)
      .sort()
      .map((key) => JSON.stringify(key) + ':' + stableStringify(obj[key]))
      .join(',') +
    '}'
  );
}

/**
 * MCP 写操作的二次确认令牌。
 * 首次调用（不带 confirmToken）只返回令牌、不执行任何操作；
 * 令牌是 HMAC(工具 + 调用身份 + 参数摘要 + 过期时间)，绑定参数与身份，3 分钟内有效，
 * 因此"换参数"或"换人"都必须重新确认，无法拿旧令牌绕过。
 */
@Injectable()
export class McpConfirmService {
  readonly ttlMs = 180_000;

  constructor(private readonly config: AppConfigService) {}

  digestArgs(args: unknown): string {
    return createHash('sha256').update(stableStringify(args)).digest('base64url');
  }

  issue(tool: string, actor: string, argsDigest: string, now = Date.now()): { confirmToken: string; expiresAt: string } {
    const exp = now + this.ttlMs;
    const payload = Buffer.from(JSON.stringify({ v: 1, tool, actor, args: argsDigest, exp })).toString('base64url');
    return { confirmToken: `${payload}.${this.sign(payload)}`, expiresAt: new Date(exp).toISOString() };
  }

  verify(token: string, tool: string, actor: string, argsDigest: string, now = Date.now()): { ok: true } | { ok: false; reason: string } {
    const [payload, signature] = String(token ?? '').split('.');
    if (!payload || !signature) return { ok: false, reason: '确认令牌格式不正确' };
    const expected = this.sign(payload);
    const left = Buffer.from(signature);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !timingSafeEqual(left, right)) return { ok: false, reason: '确认令牌签名无效' };

    let decoded: { v?: number; tool?: string; actor?: string; args?: string; exp?: number };
    try {
      decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      return { ok: false, reason: '确认令牌无法解析' };
    }
    if (decoded.v !== 1) return { ok: false, reason: '确认令牌版本不支持' };
    if (typeof decoded.exp !== 'number' || decoded.exp < now) return { ok: false, reason: '确认令牌已过期，请重新发起调用获取新令牌' };
    if (decoded.tool !== tool) return { ok: false, reason: '确认令牌与当前工具不匹配' };
    if (decoded.actor !== actor) return { ok: false, reason: '确认令牌与当前调用身份不匹配' };
    if (decoded.args !== argsDigest) return { ok: false, reason: '确认令牌与本次参数不匹配（参数被改动，请重新发起）' };
    return { ok: true };
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.config.jwtSecret).update(payload).digest('base64url');
  }
}
