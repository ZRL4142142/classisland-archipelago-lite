import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';
import { AuditsService } from './audits.service';
import { PaginationQuery } from '../../common/dto/pagination.dto';

class AuditQuery extends PaginationQuery {
  @IsOptional() @Type(() => Number) @IsInt() instanceId?: number;
  @IsOptional() @Type(() => Number) @IsInt() event?: number;
}

@Controller('audits')
export class AuditsController {
  constructor(private readonly audits: AuditsService) {}

  @Get()
  list(@Query() query: AuditQuery) {
    return this.audits.list(query);
  }
}
