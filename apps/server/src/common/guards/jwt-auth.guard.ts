import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/roles.decorator';
import { UsersService } from '../../modules/users/users.service';
import { ApiKeysService } from '../../modules/api-keys/api-keys.service';
import { isApiKey } from '../../modules/api-keys/api-key.util';
import type { UserEntity } from '../../database/entities';

/** 仅 SSE 事件流允许用 ?token= 传令牌（EventSource 无法自定义请求头） */
function allowsQueryToken(request: any): boolean {
  const url = String(request?.originalUrl ?? request?.url ?? '');
  const path = (request?.path ?? url.split('?')[0] ?? '').toString();
  return /\/api\/v1\/events$/.test(path) || /^\/events$/.test(path) || /\/events\?/.test(url);
}

export function extractToken(request: any): string | null {
  const header: string | undefined = request?.headers?.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  if (allowsQueryToken(request)) {
    const queryToken = request?.query?.token;
    if (typeof queryToken === 'string' && queryToken.length > 0) return queryToken;
  }
  return null;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    private readonly apiKeys: ApiKeysService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const token = extractToken(request);
    if (!token) throw new UnauthorizedException('未登录或登录已过期');

    if (isApiKey(token)) {
      const key = await this.apiKeys.authenticate(token);
      if (!key) throw new UnauthorizedException('API Key 无效、已停用或已过期');
      request.user = {
        id: -key.id,
        username: `api-key:${key.name}`,
        displayName: key.name,
        role: key.role,
        isActive: true,
      } as UserEntity;
      return true;
    }

    let payload: { sub: number };
    try {
      payload = await this.jwt.verifyAsync<{ sub: number }>(token);
    } catch {
      throw new UnauthorizedException('登录已过期，请重新登录');
    }

    const user = await this.users.findById(payload.sub);
    if (!user || !user.isActive) throw new UnauthorizedException('账号不存在或已被禁用');
    request.user = user;
    return true;
  }
}
