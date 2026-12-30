import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';
import type { CommandRequest, ConsoleCommandType } from '@archipelago/shared';
import { CommandsService } from './commands.service';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserEntity } from '../../database/entities';

class TargetDto {
  @IsIn(['instance', 'group', 'all']) type!: 'instance' | 'group' | 'all';
  @IsOptional() @Type(() => Number) @IsInt({ each: true }) ids?: number[];
}

class CreateCommandDto {
  @ValidateNested() @Type(() => TargetDto) target!: TargetDto;
  @IsIn(['notification', 'restart', 'dataUpdated', 'getClientConfig']) type!: ConsoleCommandType;
  @IsOptional() payload?: CommandRequest['payload'];
  @IsOptional() @IsString() note?: string;
}

@Controller('commands')
export class CommandsController {
  constructor(private readonly commands: CommandsService) {}

  @Post()
  @Roles('admin', 'teacher')
  send(@Body() body: CreateCommandDto, @CurrentUser() user: UserEntity) {
    return this.commands.send(body as unknown as CommandRequest, user.username);
  }

  @Get()
  list(@Query() query: PaginationQuery) {
    return this.commands.list(query);
  }
}
