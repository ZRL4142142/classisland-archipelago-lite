import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { UserEntity } from '../../database/entities';

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): UserEntity => {
  const request = ctx.switchToHttp().getRequest();
  return request.user as UserEntity;
});
