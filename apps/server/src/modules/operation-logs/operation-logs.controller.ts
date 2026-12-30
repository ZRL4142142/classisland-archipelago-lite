import { Controller, Get, Query } from '@nestjs/common';
import { OperationLogsService, type OperationOutcome } from './operation-logs.service';
import { Roles } from '../../common/decorators/roles.decorator';

/** 控制面操作审计（仅管理员可见） */
@Controller('operation-logs')
export class OperationLogsController {
  constructor(private readonly logs: OperationLogsService) {}

  @Get()
  @Roles('admin')
  list(
    @Query('action') action?: string,
    @Query('actor') actor?: string,
    @Query('outcome') outcome?: OperationOutcome,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.logs.list({ action, actor, outcome, page: Number(page) || 1, pageSize: Number(pageSize) || 20 });
  }
}
