import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hotp,
  normalizeRecoveryCode,
  otpauthUri,
  totp,
  verifyTotp,
} from '../../src/common/totp';

/** RFC 6238 附录 B 的测试密钥：ASCII "12345678901234567890" */
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890', 'ascii'));

describe('TOTP（RFC 6238 / RFC 4226）', () => {
  it('Base32 编解码可往返', () => {
    const raw = Buffer.from('12345678901234567890', 'ascii');
    expect(base32Decode(base32Encode(raw)).toString('ascii')).toBe('12345678901234567890');
  });

  it('HOTP 与 RFC 4226 测试向量一致（6 位）', () => {
    // RFC 4226 附录 D：计数 0..3 的 6 位截断结果
    expect(hotp(RFC_SECRET, 0)).toBe('755224');
    expect(hotp(RFC_SECRET, 1)).toBe('287082');
    expect(hotp(RFC_SECRET, 2)).toBe('359152');
  });

  it('TOTP 与 RFC 6238 测试向量一致（T=59s）', () => {
    expect(totp(RFC_SECRET, 59_000)).toBe('287082');
  });

  it('verifyTotp 接受当前时间步与 ±1 步漂移，拒绝错误码', () => {
    const secret = generateTotpSecret();
    const now = 1_800_000_000_000;
    const code = totp(secret, now);
    expect(verifyTotp(secret, code, { atMs: now })).toBe(true);
    expect(verifyTotp(secret, code, { atMs: now + 30_000 })).toBe(true);
    expect(verifyTotp(secret, code, { atMs: now + 120_000 })).toBe(false);
    const wrongCode = code === '000000' ? '111111' : '000000';
    expect(verifyTotp(secret, wrongCode, { atMs: now })).toBe(false);
    expect(verifyTotp(secret, 'abcdef', { atMs: now })).toBe(false);
  });

  it('generateTotpSecret 为 32 位 Base32 且不重复', () => {
    const a = generateTotpSecret();
    const b = generateTotpSecret();
    expect(a).toMatch(/^[A-Z2-7]{32}$/);
    expect(a).not.toBe(b);
  });

  it('otpauthUri 带标准参数', () => {
    const uri = otpauthUri({ issuer: 'Archipelago 集控', account: 'admin', secret: 'ABCDEF' });
    expect(uri.startsWith('otpauth://totp/')).toBe(true);
    expect(uri).toContain('secret=ABCDEF');
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
    expect(uri).toContain('algorithm=SHA1');
  });

  it('恢复码格式为 XXXXX-XXXXX，且归一化后大小写/分隔符等价', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    for (const code of codes) expect(code).toMatch(/^[0-9A-F]{5}-[0-9A-F]{5}$/);
    expect(normalizeRecoveryCode('abcde-12345')).toBe('ABCDE12345');
    expect(normalizeRecoveryCode(codes[0])).toBe(codes[0].replace('-', ''));
  });
});
