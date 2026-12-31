import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@archipelago/shared';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../decorators/roles.decorator';
import type { UserEntity } from '../../database/entities';
import { OperationLogsService } from '../../modules/operation-logs/operation-logs.service';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly operationLogs: OperationLogsService,
  ) {}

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

    const request = context.switchToHttp().getRequest();
    const user = request.user as UserEntity | undefined;
    if (!user) throw new ForbiddenException('没有访问权限');
    if (!roles.includes(user.role)) {
      // 越权尝试同样写入操作审计（outcome=denied），便于追溯谁试图执行了无权操作
      const method = String(request?.method ?? '').toUpperCase();
      const path = String(request?.originalUrl ?? request?.url ?? '').split('?')[0];
      void this.operationLogs.record({
        actor: user.username,
        actorRole: user.role,
        action: `${context.getClass().name.replace(/Controller$/, '')}.${context.getHandler().name}`,
        target: `${method} ${path}`,
        outcome: 'denied',
        message: `角色 ${user.role} 无权执行（需要 ${roles.join('/')}）`,
        detail: { method, path, requiredRoles: roles },
      });
      throw new ForbiddenException('当前角色没有该操作权限');
    }
    return true;
  }
}
