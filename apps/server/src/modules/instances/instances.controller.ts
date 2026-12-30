import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';
import { InstancesService } from './instances.service';
import { AuditsService } from '../audits/audits.service';
import { UploadsService } from '../uploads/uploads.service';
import { CommandsService } from '../commands/commands.service';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import type { CommandRequest, ConsoleCommandType } from '@archipelago/shared';

class InstanceListQuery extends PaginationQuery {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() groupId?: number;
  @IsOptional() @IsIn(['online', 'offline']) status?: 'online' | 'offline';
}

class CreateInstanceDto {
  @IsString() clientId!: string;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @Type(() => Number) @IsInt() groupId?: number | null;
  @IsOptional() @IsString() note?: string;
}

class UpdateInstanceDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() clientId?: string;
  @IsOptional() @Type(() => Number) @IsInt() groupId?: number | null;
}

class CreateGroupDto {
  @IsString() name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() color?: string;
  @IsOptional() @Type(() => Number) @IsInt() sortOrder?: number;
}

class UpdateGroupDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() color?: string;
  @IsOptional() @Type(() => Number) @IsInt() sortOrder?: number;
}

class TargetDto {
  @IsIn(['instance', 'group', 'all']) type!: 'instance' | 'group' | 'all';
  @IsOptional() @Type(() => Number) @IsInt({ each: true }) ids?: number[];
}

class SendCommandDto {
  @IsIn(['notification', 'restart', 'dataUpdated', 'getClientConfig']) type!: ConsoleCommandType;
  @IsOptional() payload?: Record<string, unknown>;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @ValidateNested() @Type(() => TargetDto) target?: TargetDto;
}

@Controller()
export class InstancesController {
  constructor(
    private readonly instances: InstancesService,
    private readonly audits: AuditsService,
    private readonly uploads: UploadsService,
    private readonly commands: CommandsService,
  ) {}

  /* ---------- 实例 ---------- */

  @Get('instances')
  list(@Query() query: InstanceListQuery) {
    return this.instances.list(query);
  }

  @Get('instances/:id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.instances.detail(id);
  }

  @Post('instances')
  @Roles('admin', 'teacher')
  create(@Body() body: CreateInstanceDto) {
    return this.instances.create(body);
  }

  @Patch('instances/:id')
  @Roles('admin', 'teacher')
  update(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateInstanceDto) {
    return this.instances.update(id, body);
  }

  @Delete('instances/:id')
  @Roles('admin')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.instances.remove(id);
    return { success: true };
  }

  @Get('instances/:id/audits')
  async auditsOf(@Param('id', ParseIntPipe) id: number, @Query() query: PaginationQuery) {
    const instance = await this.instances.findByIdOrFail(id);
    return this.audits.list({ instanceId: instance.id, page: query.page, pageSize: query.pageSize });
  }

  @Get('instances/:id/uploads')
  async uploadsOf(@Param('id', ParseIntPipe) id: number, @Query() query: PaginationQuery) {
    const instance = await this.instances.findByIdOrFail(id);
    return this.uploads.list({ instanceId: instance.id, page: query.page, pageSize: query.pageSize });
  }

  @Post('instances/:id/commands')
  @Roles('admin', 'teacher')
  async sendCommand(@Param('id', ParseIntPipe) id: number, @Body() body: SendCommandDto) {
    const instance = await this.instances.findByIdOrFail(id);
    const request: CommandRequest = {
      target: { type: 'instance', ids: [instance.id] },
      type: body.type,
      payload: (body.payload ?? {}) as CommandRequest['payload'],
      note: body.note,
    };
    return this.commands.send(request);
  }

  /* ---------- 分组 ---------- */

  @Get('groups')
  listGroups() {
    return this.instances.listGroups();
  }

  @Post('groups')
  @Roles('admin', 'teacher')
  createGroup(@Body() body: CreateGroupDto) {
    return this.instances.createGroup(body);
  }

  @Patch('groups/:id')
  @Roles('admin', 'teacher')
  updateGroup(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateGroupDto) {
    return this.instances.updateGroup(id, body);
  }

  @Delete('groups/:id')
  @Roles('admin')
  async removeGroup(@Param('id', ParseIntPipe) id: number) {
    await this.instances.removeGroup(id);
    return { success: true };
  }

  @Post('groups/:id/commands')
  @Roles('admin', 'teacher')
  async sendGroupCommand(@Param('id', ParseIntPipe) id: number, @Body() body: SendCommandDto) {
    const group = (await this.instances.listGroups()).find((g) => g.id === id);
    if (!group) throw new NotFoundException('分组不存在');
    const request: CommandRequest = {
      target: { type: 'group', ids: [id] },
      type: body.type,
      payload: (body.payload ?? {}) as CommandRequest['payload'],
      note: body.note,
    };
    return this.commands.send(request);
  }
}
