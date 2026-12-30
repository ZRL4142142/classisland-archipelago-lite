import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@archipelago/shared';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../decorators/roles.decorator';
import type { UserEntity } from '../../database/entities';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const user = context.switchToHttp().getRequest().user as UserEntity | undefined;
    if (!user) throw new ForbiddenException('没有访问权限');
    if (!roles.includes(user.role)) throw new ForbiddenException('当前角色没有该操作权限');
    return true;
  }
}
