import { describe, expect, it } from 'vitest';
import { sanitizeAuditPayload } from '../../src/modules/operation-logs/operation-logs.interceptor';

describe('操作审计参数脱敏', () => {
  it('隐藏口令与令牌类字段，保留普通参数', () => {
    const out = sanitizeAuditPayload({
      username: 'teacher1',
      password: 'p@ssw0rd',
      newPassword: 'next-password',
      confirmToken: 'token.part',
      nested: { apiKey: 'ak_xxx', keep: 1 },
    }) as Record<string, any>;
    expect(out.username).toBe('teacher1');
    expect(out.password).toBe('[redacted]');
    expect(out.newPassword).toBe('[redacted]');
    expect(out.confirmToken).toBe('[redacted]');
    expect(out.nested.apiKey).toBe('[redacted]');
    expect(out.nested.keep).toBe(1);
  });

  it('折叠超长字符串并限制数组长度', () => {
    const out = sanitizeAuditPayload({
      workbook: 'x'.repeat(2000),
      ids: Array.from({ length: 30 }, (_, index) => index),
    }) as Record<string, any>;
    expect(out.workbook).toBe('[string 2000 chars]');
    expect(out.ids).toHaveLength(20);
  });
});
