import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { timingSafeEqual } from 'crypto';
import type { UserRole } from '@archipelago/shared';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { isApiKey } from '../api-keys/api-key.util';
import type { McpIdentity } from './mcp-tools.service';

/**
 * MCP 端点的身份解析：
 *  - 长期 API Key（Authorization: Bearer cimcp_xxx 或 X-Api-Key）→ 等效管理员；
 *  - 用户登录 JWT（Authorization: Bearer <accessToken>）→ 按用户角色授权。
 */
@Injectable()
export class McpAuthService {
  constructor(
    private readonly settings: SettingsService,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    private readonly apiKeys: ApiKeysService,
  ) {}

  async resolve(request: { headers?: Record<string, unknown> }): Promise<McpIdentity | null> {
    const headers = request?.headers ?? {};
    const authorization = String(headers['authorization'] ?? '');
    const apiKeyHeader = String(headers['x-api-key'] ?? '');
    const token = authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : apiKeyHeader.trim();
    if (!token) return null;

    if (isApiKey(token)) {
      const key = await this.apiKeys.authenticate(token);
      if (!key) return null;
      return { name: key.name, role: key.role, via: 'api-key' };
    }

    const expected = await this.settings.getMcpApiKey();
    if (this.safeEqual(token, expected)) {
      return { name: 'mcp-api-key', role: 'admin', via: 'api-key' };
    }

    try {
      const payload = await this.jwt.verifyAsync<{ sub: number }>(token);
      const user = await this.users.findById(payload.sub);
      if (!user || !user.isActive) return null;
      return { name: user.username, role: user.role as UserRole, via: 'jwt' };
    } catch {
      return null;
    }
  }

  private safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    if (left.length !== right.length || left.length === 0) return false;
    return timingSafeEqual(left, right);
  }
}
