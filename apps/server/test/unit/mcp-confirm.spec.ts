import { describe, expect, it } from 'vitest';
import { McpConfirmService, stableStringify } from '../../src/modules/mcp/mcp-confirm.service';
import type { AppConfigService } from '../../src/config/app-config.service';

const confirm = new McpConfirmService({ jwtSecret: 'unit-test-secret' } as AppConfigService);
const digest = (args: unknown) => confirm.digestArgs(args);

describe('stableStringify', () => {
  it('对象键顺序不影响结果', () => {
    expect(stableStringify({ b: 1, a: { y: 2, x: 1 } })).toBe('{"a":{"x":1,"y":2},"b":1}');
  });

  it('数组保持原有顺序', () => {
    expect(stableStringify([3, 1, 2])).toBe('[3,1,2]');
  });
});

describe('McpConfirmService 二次确认令牌', () => {
  const args = { target: 'all', type: 'dataUpdated' };
  const actor = 'mcp:api-key';

  it('同一参数、身份、工具下验证通过', () => {
    const { confirmToken } = confirm.issue('send_command', actor, digest(args));
    expect(confirm.verify(confirmToken, 'send_command', actor, digest(args))).toEqual({ ok: true });
  });

  it('参数被改动后令牌失效', () => {
    const { confirmToken } = confirm.issue('send_command', actor, digest(args));
    const verdict = confirm.verify(confirmToken, 'send_command', actor, digest({ ...args, target: 'instance' }));
    expect(verdict.ok).toBe(false);
  });

  it('换工具或换身份后令牌失效', () => {
    const { confirmToken } = confirm.issue('send_command', actor, digest(args));
    expect(confirm.verify(confirmToken, 'send_notification', actor, digest(args)).ok).toBe(false);
    expect(confirm.verify(confirmToken, 'send_command', 'mcp:other', digest(args)).ok).toBe(false);
  });

  it('过期令牌失效', () => {
    const issuedAt = Date.now();
    const { confirmToken } = confirm.issue('send_command', actor, digest(args), issuedAt);
    expect(confirm.verify(confirmToken, 'send_command', actor, digest(args), issuedAt + 1000).ok).toBe(true);
    expect(confirm.verify(confirmToken, 'send_command', actor, digest(args), issuedAt + confirm.ttlMs + 1).ok).toBe(false);
  });

  it('篡改签名或格式错误时失效', () => {
    const { confirmToken } = confirm.issue('send_command', actor, digest(args));
    expect(confirm.verify(confirmToken.slice(0, -2) + 'xx', 'send_command', actor, digest(args)).ok).toBe(false);
    expect(confirm.verify('not-a-token', 'send_command', actor, digest(args)).ok).toBe(false);
  });
});
