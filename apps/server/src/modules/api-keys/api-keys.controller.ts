import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { ApiKeyCreateResultDto, ApiKeyDto, UserRole } from '@archipelago/shared';
import { ApiKeysService } from './api-keys.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserEntity } from '../../database/entities';

const ROLES: UserRole[] = ['admin', 'teacher', 'viewer'];

class CreateApiKeyDto {
  @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @IsIn(ROLES) role!: UserRole;
  @IsOptional() @IsInt() @Min(1) @Max(3650) expiresInDays?: number;
}

@Controller('api-keys')
@Roles('admin')
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeysService) {}

  @Get()
  list(): Promise<ApiKeyDto[]> {
    return this.apiKeys.list();
  }

  @Post()
  create(@Body() body: CreateApiKeyDto, @CurrentUser() me: UserEntity): Promise<ApiKeyCreateResultDto> {
    return this.apiKeys.create({ name: body.name, role: body.role, expiresInDays: body.expiresInDays ?? null, createdBy: me?.username ?? '' });
  }

  @Post(':id/rotate')
  rotate(@Param('id', ParseIntPipe) id: number, @CurrentUser() me: UserEntity): Promise<ApiKeyCreateResultDto> {
    return this.apiKeys.rotate(id, me?.username ?? '');
  }

  @Delete(':id')
  revoke(@Param('id', ParseIntPipe) id: number, @CurrentUser() me: UserEntity): Promise<ApiKeyDto> {
    return this.apiKeys.revoke(id, me?.username ?? '');
  }
}
