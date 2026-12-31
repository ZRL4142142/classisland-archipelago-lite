import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { InvitationDto, UserRole } from '@archipelago/shared';
import { InvitationsService } from './invitations.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserEntity } from '../../database/entities';

const ROLES: UserRole[] = ['admin', 'teacher', 'viewer'];

class CreateInvitationDto {
  @IsIn(ROLES) role!: UserRole;
  @IsOptional() @IsString() @MaxLength(128) note?: string;
  @IsOptional() @IsInt() @Min(1) @Max(720) expiresInHours?: number;
}

@Controller('invitations')
@Roles('admin')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  list(): Promise<InvitationDto[]> {
    return this.invitations.list();
  }

  @Post()
  create(@Body() body: CreateInvitationDto, @CurrentUser() me: UserEntity): Promise<InvitationDto> {
    return this.invitations.create({ role: body.role, note: body.note, expiresInHours: body.expiresInHours, createdBy: me?.username ?? '' });
  }

  @Delete(':id')
  revoke(@Param('id', ParseIntPipe) id: number, @CurrentUser() me: UserEntity): Promise<{ success: boolean }> {
    return this.invitations.revoke(id, me?.username ?? '');
  }
}
