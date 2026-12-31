import { createHash, randomBytes } from 'crypto';

/** API Key 统一前缀，便于与 JWT 区分 */
export const API_KEY_PREFIX = 'ak_';

export interface GeneratedApiKey {
  apiKey: string;
  keyPrefix: string;
  keyHash: string;
}

export function hashApiKey(apiKey: string): string {
  return createHash('sha256').update(apiKey, 'utf8').digest('hex');
}

export function isApiKey(token: unknown): token is string {
  return typeof token === 'string' && token.startsWith(API_KEY_PREFIX) && token.length >= 16;
}

export function apiKeyPrefix(apiKey: string): string {
  return apiKey.slice(0, 10);
}

export function generateApiKey(): GeneratedApiKey {
  const apiKey = `${API_KEY_PREFIX}${randomBytes(24).toString('hex')}`;
  return { apiKey, keyPrefix: apiKeyPrefix(apiKey), keyHash: hashApiKey(apiKey) };
}
