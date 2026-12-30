import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { IsIn, IsOptional, IsString } from 'class-validator';
import type { ScopeType } from '@archipelago/shared';
import { DistributionService, type DistributionInput } from './distribution.service';
import { Roles } from '../../common/decorators/roles.decorator';

class DistributionQuery {
  @IsOptional() @IsIn(['global', 'group', 'instance']) scopeType?: ScopeType;
  @IsOptional() @IsString() scopeId?: string;
}

@Controller('distribution')
export class DistributionController {
  constructor(private readonly distribution: DistributionService) {}

  @Get(':kind')
  list(@Param('kind') kind: string, @Query() query: DistributionQuery) {
    return this.distribution.list(kind, query);
  }

  @Post(':kind')
  @Roles('admin', 'teacher')
  create(@Param('kind') kind: string, @Body() body: DistributionInput) {
    return this.distribution.create(kind, body);
  }

  @Patch(':kind/:id')
  @Roles('admin', 'teacher')
  update(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number, @Body() body: Partial<DistributionInput>) {
    return this.distribution.update(kind, id, body);
  }

  @Delete(':kind/:id')
  @Roles('admin', 'teacher')
  async remove(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number) {
    await this.distribution.remove(kind, id);
    return { success: true };
  }

  @Post(':kind/:id/bump')
  @Roles('admin', 'teacher')
  bump(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number) {
    return this.distribution.bump(kind, id);
  }
}
