import { describe, expect, it } from 'vitest';
import { API_KEY_PREFIX, apiKeyPrefix, generateApiKey, hashApiKey, isApiKey } from '../../src/modules/api-keys/api-key.util';

describe('API Key 工具', () => {
  it('生成的 Key 带 ak_ 前缀、48 位十六进制、哈希稳定', () => {
    const { apiKey, keyPrefix, keyHash } = generateApiKey();
    expect(apiKey.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(apiKey).toMatch(/^ak_[0-9a-f]{48}$/);
    expect(keyPrefix).toBe(apiKey.slice(0, 10));
    expect(keyPrefix).toBe(apiKeyPrefix(apiKey));
    expect(keyHash).toBe(hashApiKey(apiKey));
    expect(keyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('两次生成不重复', () => {
    expect(generateApiKey().apiKey).not.toBe(generateApiKey().apiKey);
  });

  it('isApiKey 只接受合法的 ak_ 形态', () => {
    expect(isApiKey(generateApiKey().apiKey)).toBe(true);
    expect(isApiKey('ak_short')).toBe(false);
    expect(isApiKey('cimcp_abcdef0123456789')).toBe(false);
    expect(isApiKey('eyJhbGciOiJIUzI1NiJ9.payload.sig')).toBe(false);
    expect(isApiKey(undefined)).toBe(false);
  });
});
