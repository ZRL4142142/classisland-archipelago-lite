import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { InvitationsService } from '../invitations/invitations.service';
import { Public } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserEntity } from '../../database/entities';

class LoginDto {
  @IsString() username!: string;
  @IsString() password!: string;
  @IsOptional() @IsString() totpCode?: string;
  @IsOptional() @IsString() recoveryCode?: string;
}

class RegisterDto {
  @IsString() token!: string;
  @IsString() username!: string;
  @IsOptional() @IsString() displayName?: string;
  @IsString() @MinLength(6) password!: string;
}

class ChangePasswordDto {
  @IsString() oldPassword!: string;
  @IsString() @MinLength(6) newPassword!: string;
}

class TotpEnableDto {
  @IsString() code!: string;
}

class TotpDisableDto {
  @IsString() password!: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
    private readonly invitations: InvitationsService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: LoginDto) {
    return this.auth.login(body.username, body.password, { totpCode: body.totpCode, recoveryCode: body.recoveryCode });
  }

  @Public()
  @Get('invitations/:token')
  invitationInfo(@Param('token') token: string) {
    return this.invitations.describe(token);
  }

  @Public()
  @Post('register')
  @HttpCode(200)
  register(@Body() body: RegisterDto) {
    return this.auth.register({ token: body.token, username: body.username, displayName: body.displayName, password: body.password });
  }

  @Get('me')
  me(@CurrentUser() user: UserEntity) {
    return this.users.toDto(user);
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: UserEntity, @Body() body: ChangePasswordDto) {
    await this.auth.changePassword(user.id, body.oldPassword, body.newPassword);
  }

  @Post('totp/setup')
  @HttpCode(200)
  totpSetup(@CurrentUser() user: UserEntity) {
    return this.auth.startTotpSetup(user.id);
  }

  @Post('totp/enable')
  @HttpCode(200)
  totpEnable(@CurrentUser() user: UserEntity, @Body() body: TotpEnableDto) {
    return this.auth.enableTotp(user.id, body.code);
  }

  @Post('totp/disable')
  @HttpCode(204)
  async totpDisable(@CurrentUser() user: UserEntity, @Body() body: TotpDisableDto) {
    await this.auth.disableTotp(user.id, body.password);
  }
}
