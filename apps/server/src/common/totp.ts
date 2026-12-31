import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 Base32 编码（去掉填充） */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export const TOTP_PERIOD = 30;
export const TOTP_DIGITS = 6;

/** 生成 160 位随机 Base32 Secret */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** HOTP（RFC 4226）：HMAC-SHA1 + 动态截断 */
export function hotp(secret: string | Buffer, counter: number, digits = TOTP_DIGITS): string {
  const key = typeof secret === 'string' ? base32Decode(secret) : secret;
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** TOTP（RFC 6238，30 秒步长） */
export function totp(secret: string, atMs = Date.now()): string {
  return hotp(secret, Math.floor(atMs / 1000 / TOTP_PERIOD));
}

/** 校验动态口令，允许 ±window 个时间步的时钟漂移 */
export function verifyTotp(secret: string, token: string, options: { atMs?: number; window?: number } = {}): boolean {
  const normalized = String(token ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  if (!secret) return false;
  const atMs = options.atMs ?? Date.now();
  const window = options.window ?? 1;
  const counter = Math.floor(atMs / 1000 / TOTP_PERIOD);
  const provided = Buffer.from(normalized, 'utf8');
  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = counter + offset;
    if (candidate < 0) continue;
    const expected = Buffer.from(hotp(secret, candidate), 'utf8');
    if (expected.length === provided.length && timingSafeEqual(expected, provided)) return true;
  }
  return false;
}

/** 生成 otpauth:// 链接（可交给身份验证器 App 或二维码生成器） */
export function otpauthUri(params: { issuer: string; account: string; secret: string }): string {
  const label = `${encodeURIComponent(params.issuer)}:${encodeURIComponent(params.account)}`;
  const query = new URLSearchParams({
    secret: params.secret,
    issuer: params.issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/** 生成一次性恢复码（形如 ABCDE-12345） */
export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = randomBytes(5).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}

/** 归一化恢复码：去掉分隔符并大写 */
export function normalizeRecoveryCode(code: string): string {
  return String(code ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}
