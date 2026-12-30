import { BadRequestException, Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { UsersService } from './users.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserEntity } from '../../database/entities';
import type { UserRole } from '@archipelago/shared';

const ROLES: UserRole[] = ['admin', 'teacher', 'viewer'];

class CreateUserDto {
  @IsString() username!: string;
  @IsOptional() @IsString() displayName?: string;
  @IsString() @MinLength(6) password!: string;
  @IsIn(ROLES) role!: UserRole;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class UpdateUserDto {
  @IsOptional() @IsString() displayName?: string;
  @IsOptional() @IsIn(ROLES) role?: UserRole;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MinLength(6) password?: string;
}

@Controller('users')
@Roles('admin')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(@Body() body: CreateUserDto) {
    return this.users.create(body);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateUserDto) {
    return this.users.update(id, body);
  }

  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() me: UserEntity) {
    if (me.id === id) throw new BadRequestException('不能删除当前登录的账号');
    await this.users.remove(id);
    return { success: true };
  }
}
