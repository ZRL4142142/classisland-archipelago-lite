import { describe, expect, it } from 'vitest';
import { validateEnv } from '../../src/config/env.validation';

describe('validateEnv', () => {
  it('空环境直接通过（所有项都有默认值）', () => {
    expect(validateEnv({})).toEqual({});
  });

  it('端口类变量必须是整数', () => {
    expect(() => validateEnv({ HTTP_PORT: 'abc' })).toThrow(/HTTP_PORT/);
    expect(() => validateEnv({ GRPC_PORT: '9999999' })).toThrow(/GRPC_PORT/);
    expect(() => validateEnv({ HTTP_PORT: '0' })).toThrow(/HTTP_PORT/);
    expect(() => validateEnv({ HTTP_PORT: '65536' })).toThrow(/HTTP_PORT/);
    expect(validateEnv({ HTTP_PORT: '50050' }).HTTP_PORT).toBe('50050');
    expect(validateEnv({ HTTP_PORT: '65535' }).HTTP_PORT).toBe('65535');
    expect(validateEnv({ GATEWAY_PORT: '0' }).GATEWAY_PORT).toBe('0');
    expect(() => validateEnv({ GATEWAY_PORT: '65536' })).toThrow(/GATEWAY_PORT/);
  });

  it('DB_SYNC 只接受布尔写法', () => {
    expect(() => validateEnv({ DB_SYNC: 'maybe' })).toThrow(/DB_SYNC/);
    expect(validateEnv({ DB_SYNC: 'TRUE' }).DB_SYNC).toBe('true');
  });

  it('生产环境必须覆盖默认密钥与默认密码', () => {
    expect(() => validateEnv({ NODE_ENV: 'production', JWT_SECRET: 'change-me-in-production', ADMIN_PASSWORD: 'strong-password' })).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ NODE_ENV: 'production', JWT_SECRET: 'a-very-long-production-secret', ADMIN_PASSWORD: 'admin12345' })).toThrow(/ADMIN_PASSWORD/);
    const ok = validateEnv({ NODE_ENV: 'production', JWT_SECRET: 'a-very-long-production-secret', ADMIN_PASSWORD: 'strong-password' });
    expect(ok.NODE_ENV).toBe('production');
  });
});
